import mongoose from 'mongoose';
import { Resend } from 'resend';
import { env } from '../config/env.js';
import { EmailDeliveryRecord } from '../models/EmailDeliveryRecord.js';

export const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export const formatInTimezone = (dateValue, timeZone = 'UTC') => {
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return String(dateValue);
  try {
    const local = new Intl.DateTimeFormat('en-US', {
      timeZone,
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date);
    const utc = new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date);
    return `${local} (${timeZone}) / ${utc} UTC`;
  } catch {
    return `${date.toISOString()} UTC`;
  }
};

export const createEmailService = ({
  resendApiKey = env.resendApiKey,
  emailFrom = env.emailFrom,
  frontendUrl = env.frontendUrl,
  ResendClient = Resend,
  DeliveryRecordModel = EmailDeliveryRecord,
} = {}) => {
  const client = resendApiKey ? new ResendClient(resendApiKey) : null;

  const canPersist = () =>
    mongoose.connection.readyState === 1 || DeliveryRecordModel !== EmailDeliveryRecord;

  const recordDelivery = async (payload) => {
    try {
      if (!canPersist()) return null;
      return await DeliveryRecordModel.create(payload);
    } catch (error) {
      if (error?.code === 11000) return null;
      console.warn(`EmailDeliveryRecord persistence skipped: ${error.message}`);
      return null;
    }
  };

  const sendTransactionalEmail = async ({
    to,
    userId,
    notificationId,
    templateKey,
    subject,
    html,
    text,
    idempotencyKey,
  }) => {
    if (idempotencyKey && canPersist()) {
      const existing = await DeliveryRecordModel.findOne({ idempotencyKey }).lean();
      if (existing && existing.status === 'sent') {
        return { sent: true, deduplicated: true, messageId: existing.providerMessageId };
      }
      if (existing) {
        return { sent: false, deduplicated: true, status: existing.status };
      }
    }

    if (!client) {
      console.warn(
        `RESEND_API_KEY is not configured; skipping live email delivery (${templateKey}).`,
      );
      await recordDelivery({
        recipientEmail: to,
        recipientUserId: userId,
        notificationId,
        templateKey,
        subject,
        provider: 'resend',
        status: 'queued',
        errorMessage: 'RESEND_API_KEY not configured',
        attempts: 0,
        ...(idempotencyKey ? { idempotencyKey } : {}),
        payloadSnapshot: { subject, html, text },
      });
      return { sent: false, skipped: true };
    }

    try {
      const response = await client.emails.send({
        from: emailFrom,
        to,
        subject,
        html,
        text,
      });

      const providerMessageId = response?.data?.id || response?.id;
      const errorMsg = response?.error?.message;

      if (errorMsg) {
        await recordDelivery({
          recipientEmail: to,
          recipientUserId: userId,
          notificationId,
          templateKey,
          subject,
          provider: 'resend',
          status: 'failed',
          errorMessage: String(errorMsg).slice(0, 900),
          attempts: 1,
          maxAttempts: 3,
          nextRetryAt: new Date(Date.now() + 2 * 60 * 1000),
          ...(idempotencyKey ? { idempotencyKey } : {}),
          payloadSnapshot: { subject, html, text },
        });
        return { sent: false, error: 'Email provider rejected the delivery request.' };
      }

      await recordDelivery({
        recipientEmail: to,
        recipientUserId: userId,
        notificationId,
        templateKey,
        subject,
        provider: 'resend',
        providerMessageId,
        status: 'sent',
        attempts: 1,
        sentAt: new Date(),
        ...(idempotencyKey ? { idempotencyKey } : {}),
      });

      return { sent: true, messageId: providerMessageId };
    } catch (error) {
      await recordDelivery({
        recipientEmail: to,
        recipientUserId: userId,
        notificationId,
        templateKey,
        subject,
        provider: 'resend',
        status: 'failed',
        errorMessage: String(error.message || 'Provider error').slice(0, 900),
        attempts: 1,
        maxAttempts: 3,
        nextRetryAt: new Date(Date.now() + 2 * 60 * 1000),
        ...(idempotencyKey ? { idempotencyKey } : {}),
        payloadSnapshot: { subject, html, text },
      });
      return { sent: false, error: 'Email provider unavailable.' };
    }
  };

  const retryFailedEmails = async ({ now = new Date(), batchSize = 20 } = {}) => {
    if (!client || !canPersist()) {
      return { retried: 0, sent: 0 };
    }

    const candidates = await DeliveryRecordModel.find({
      status: 'failed',
    }).lean();

    const due = candidates
      .filter(
        (rec) =>
          (rec.attempts || 0) < (rec.maxAttempts || 3) &&
          (!rec.nextRetryAt || new Date(rec.nextRetryAt) <= now) &&
          rec.payloadSnapshot?.html,
      )
      .slice(0, batchSize);

    let retried = 0;
    let sent = 0;

    for (const item of due) {
      const doc = await DeliveryRecordModel.findById(item._id);
      if (!doc || doc.status !== 'failed') continue;
      const nextAttempt = (doc.attempts || 0) + 1;
      doc.attempts = nextAttempt;
      retried += 1;

      try {
        const response = await client.emails.send({
          from: emailFrom,
          to: doc.recipientEmail,
          subject: doc.subject,
          html: doc.payloadSnapshot.html,
          text: doc.payloadSnapshot.text || doc.subject,
        });
        const errorMsg = response?.error?.message;
        if (errorMsg) {
          doc.errorMessage = String(errorMsg).slice(0, 900);
          doc.nextRetryAt = new Date(now.getTime() + nextAttempt * 5 * 60 * 1000);
          await doc.save();
          continue;
        }
        doc.status = 'sent';
        doc.providerMessageId = response?.data?.id || response?.id;
        doc.sentAt = new Date();
        doc.errorMessage = undefined;
        doc.nextRetryAt = undefined;
        await doc.save();
        sent += 1;
      } catch (err) {
        doc.errorMessage = String(err.message || 'Retry error').slice(0, 900);
        doc.nextRetryAt = new Date(now.getTime() + nextAttempt * 5 * 60 * 1000);
        await doc.save();
      }
    }

    return { retried, sent };
  };

  const sendVerificationEmail = async ({ user, verificationToken }) => {
    const verifyUrl = `${frontendUrl}/verify-email?token=${encodeURIComponent(verificationToken)}`;
    return sendTransactionalEmail({
      to: user.email,
      userId: user._id,
      templateKey: 'email_verification',
      subject: 'Verify your JobConnect email address',
      html: `<p>Welcome to JobConnect, ${escapeHtml(user.name)}.</p><p>Verify your email by clicking <a href="${verifyUrl}">Verify Email</a>.</p><p>This link expires in ${escapeHtml(env.emailVerificationTokenExpiry)} and can only be used once.</p>`,
      text: `Welcome to JobConnect, ${user.name}. Verify your email: ${verifyUrl}`,
    });
  };

  const sendPasswordResetEmail = async ({ user, resetToken }) => {
    const resetUrl = `${frontendUrl}/reset-password?token=${encodeURIComponent(resetToken)}`;
    return sendTransactionalEmail({
      to: user.email,
      userId: user._id,
      templateKey: 'password_reset',
      subject: 'Reset your JobConnect password',
      html: `<p>Hello ${escapeHtml(user.name)},</p><p>Reset your JobConnect password using this link: <a href="${resetUrl}">Reset Password</a>.</p><p>This single-use link expires in ${escapeHtml(env.passwordResetTokenExpiry)}. If you did not request this, you can safely ignore this email.</p>`,
      text: `Hello ${user.name}, reset your JobConnect password: ${resetUrl}`,
    });
  };

  const sendCompanyInvitationEmail = async ({ email, companyName, role, invitationToken }) => {
    const inviteUrl = `${frontendUrl}/recruiter/team?inviteToken=${encodeURIComponent(invitationToken)}`;
    return sendTransactionalEmail({
      to: email,
      templateKey: 'company_invitation',
      subject: `You are invited to join ${companyName} on JobConnect`,
      html: `<p>You have been invited to join <strong>${escapeHtml(companyName)}</strong> on JobConnect as <strong>${escapeHtml(role)}</strong>.</p><p>Accept or review your invitation: <a href="${inviteUrl}">Open Team Invitation</a>.</p>`,
      text: `You have been invited to join ${companyName} on JobConnect as ${role}. Open: ${inviteUrl}`,
    });
  };

  const buildInterviewEmailTemplate = ({
    eventType,
    candidateName,
    jobTitle,
    companyName,
    interview,
    applicationId,
  }) => {
    const formattedTime = formatInTimezone(interview.scheduledAt, interview.timezone);
    const locationLine =
      interview.mode === 'online'
        ? `Online Meeting Link: ${interview.meetingLink}`
        : `Location: ${interview.physicalLocation}`;

    const actionLink = `${frontendUrl}/candidate/applications/${applicationId}`;
    const labelMap = {
      scheduled: 'Interview Scheduled',
      updated: 'Interview Schedule Updated',
      cancelled: 'Interview Cancelled',
      reminder: 'Upcoming Interview Reminder',
    };
    const titleLabel = labelMap[eventType] || 'Interview Update';
    const subject = `${titleLabel}: ${jobTitle} at ${companyName}`;
    const extraLine =
      eventType === 'cancelled'
        ? `Reason: ${interview.cancelledReason || 'Cancelled by recruiting team'}`
        : `Duration: ${interview.durationMinutes} minutes | ${locationLine}`;

    const html = `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#171A35">
        <h2 style="color:#5B5CE2">${escapeHtml(titleLabel)}</h2>
        <p>Hello ${escapeHtml(candidateName)},</p>
        <p>Update regarding your interview for <strong>${escapeHtml(jobTitle)}</strong> at <strong>${escapeHtml(companyName)}</strong>:</p>
        <ul>
          <li><strong>When:</strong> ${escapeHtml(formattedTime)}</li>
          <li><strong>Details:</strong> ${escapeHtml(extraLine)}</li>
        </ul>
        ${interview.instructions && eventType !== 'cancelled' ? `<p><strong>Instructions:</strong> ${escapeHtml(interview.instructions)}</p>` : ''}
        <p><a href="${actionLink}" style="color:#5B5CE2;font-weight:bold">View Application &amp; Interview Details</a></p>
      </div>
    `;
    const text = `${titleLabel} - ${jobTitle} at ${companyName}. When: ${formattedTime}. ${extraLine}. View: ${actionLink}`;

    return {
      templateKey: `interview_${eventType}`,
      subject,
      html,
      text,
    };
  };

  const buildApplicationStatusEmailTemplate = ({
    candidateName,
    jobTitle,
    companyName,
    status,
    note,
    applicationId,
  }) => {
    const actionLink = `${frontendUrl}/candidate/applications/${applicationId}`;
    const subject = `Application Update (${status}): ${jobTitle} at ${companyName}`;
    const html = `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#171A35">
        <h2 style="color:#5B5CE2">Application Status Updated</h2>
        <p>Hello ${escapeHtml(candidateName)},</p>
        <p>Your application for <strong>${escapeHtml(jobTitle)}</strong> at <strong>${escapeHtml(companyName)}</strong> is now <strong>${escapeHtml(status)}</strong>.</p>
        ${note ? `<p><strong>Note:</strong> ${escapeHtml(note)}</p>` : ''}
        <p><a href="${actionLink}" style="color:#5B5CE2;font-weight:bold">Open Application</a></p>
      </div>
    `;
    const text = `Your application for ${jobTitle} at ${companyName} is now ${status}. View: ${actionLink}`;
    return {
      templateKey: 'application_status_changed',
      subject,
      html,
      text,
    };
  };

  const buildSavedSearchAlertEmailTemplate = ({
    candidateName,
    searchName,
    jobTitle,
    companyName,
    jobId,
  }) => {
    const jobLink = `${frontendUrl}/jobs/${jobId}`;
    const subject = `New Job Match for "${searchName}": ${jobTitle}`;
    const html = `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#171A35">
        <h2 style="color:#5B5CE2">Saved Search Job Alert</h2>
        <p>Hello ${escapeHtml(candidateName)},</p>
        <p>A newly published job matches your saved search <strong>${escapeHtml(searchName)}</strong>:</p>
        <p><strong>${escapeHtml(jobTitle)}</strong> at <strong>${escapeHtml(companyName)}</strong></p>
        <p><a href="${jobLink}" style="color:#5B5CE2;font-weight:bold">Inspect Job &amp; Check Eligibility</a></p>
      </div>
    `;
    const text = `New job matching "${searchName}": ${jobTitle} at ${companyName}. View: ${jobLink}`;
    return {
      templateKey: 'saved_search_alert',
      subject,
      html,
      text,
    };
  };

  return {
    sendTransactionalEmail,
    retryFailedEmails,
    sendVerificationEmail,
    sendPasswordResetEmail,
    sendCompanyInvitationEmail,
    buildInterviewEmailTemplate,
    buildApplicationStatusEmailTemplate,
    buildSavedSearchAlertEmailTemplate,
  };
};

export const emailService = createEmailService();
