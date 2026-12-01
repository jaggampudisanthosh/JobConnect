import { APPLICATION_STATUSES } from '../models/shared/constants.js';
import { AppError } from '../utils/AppError.js';

export const ALLOWED_PIPELINE_TRANSITIONS = Object.freeze({
  applied: ['under_review', 'shortlisted', 'rejected', 'withdrawn'],
  under_review: ['shortlisted', 'interview_scheduled', 'rejected', 'withdrawn'],
  shortlisted: ['interview_scheduled', 'offered', 'rejected', 'withdrawn'],
  interview_scheduled: ['offered', 'rejected', 'withdrawn'],
  offered: ['hired', 'rejected', 'withdrawn'],
  hired: [],
  rejected: [],
  withdrawn: [],
});

export const RECRUITER_PIPELINE_TARGETS = Object.freeze([
  'under_review',
  'shortlisted',
  'interview_scheduled',
  'offered',
  'hired',
  'rejected',
]);

export const assertValidStatusTransition = ({ currentStatus, nextStatus, actorType }) => {
  if (!APPLICATION_STATUSES.includes(nextStatus)) {
    throw new AppError('Invalid target application status.', 400, 'INVALID_STATUS');
  }

  if (actorType === 'candidate' && nextStatus !== 'withdrawn') {
    throw new AppError('Candidates may only withdraw their applications.', 403, 'FORBIDDEN_TRANSITION');
  }

  if (actorType === 'recruiter' && !RECRUITER_PIPELINE_TARGETS.includes(nextStatus)) {
    throw new AppError(
      'Recruiters cannot transition applications to this status.',
      403,
      'FORBIDDEN_TRANSITION',
    );
  }

  const allowed = ALLOWED_PIPELINE_TRANSITIONS[currentStatus] || [];
  if (!allowed.includes(nextStatus)) {
    throw new AppError(
      `Invalid status transition from '${currentStatus}' to '${nextStatus}'.`,
      409,
      'INVALID_STATUS_TRANSITION',
    );
  }
};
