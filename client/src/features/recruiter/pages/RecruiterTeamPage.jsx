import {
  ArrowRightLeft,
  Check,
  MailPlus,
  RefreshCw,
  Trash2,
  UsersRound,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  LoadingSkeleton,
  Modal,
  PageHeader,
  Select,
} from '../../../components/ui/index.js';
import { companyApi } from '../../../services/apiClient.js';
import { useAuth } from '../../auth/context/authContext.js';
import { validateEmail } from '../../auth/utils/validation.js';
import { useRecruiterCompany } from '../hooks/useRecruiterCompany.js';

export function RecruiterTeamPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const inviteTokenParam = searchParams.get('inviteToken');

  const { companies, activeCompany, selectedId, setSelectedId, loading, error, reload } =
    useRecruiterCompany();

  const [teamData, setTeamData] = useState({ members: [], invitations: [], ownershipTransfers: [] });
  const [myInvitations, setMyInvitations] = useState([]);
  const [teamLoading, setTeamLoading] = useState(false);
  const [notice, setNotice] = useState(null);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('recruiter');
  const [inviteError, setInviteError] = useState('');
  const [inviting, setInviting] = useState(false);

  const [transferTargetUserId, setTransferTargetUserId] = useState('');
  const [transferReason, setTransferReason] = useState('');
  const [confirmModal, setConfirmModal] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);

  const loadTeamAndInvites = useCallback(async (companyId) => {
    setTeamLoading(true);
    try {
      const [mineRes, teamRes] = await Promise.all([
        companyApi.listMyInvitations(),
        companyId ? companyApi.getTeam(companyId) : Promise.resolve(null),
      ]);
      setMyInvitations(mineRes?.invitations || []);
      if (teamRes) {
        setTeamData({
          members: teamRes.members || [],
          invitations: teamRes.invitations || [],
          ownershipTransfers: teamRes.ownershipTransfers || [],
        });
      }
    } catch (err) {
      setNotice({ variant: 'error', title: 'Failed to load team data', text: err.message });
    } finally {
      setTeamLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      companyApi.listMyInvitations(),
      activeCompany?.id ? companyApi.getTeam(activeCompany.id) : Promise.resolve(null),
    ])
      .then(([mineRes, teamRes]) => {
        if (!active) return;
        setMyInvitations(mineRes?.invitations || []);
        if (teamRes) {
          setTeamData({
            members: teamRes.members || [],
            invitations: teamRes.invitations || [],
            ownershipTransfers: teamRes.ownershipTransfers || [],
          });
        }
      })
      .catch((err) => {
        if (active) {
          setNotice({ variant: 'error', title: 'Failed to load team data', text: err.message });
        }
      })
      .finally(() => {
        if (active) setTeamLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeCompany?.id]);

  useEffect(() => {
    if (!inviteTokenParam) return;
    companyApi
      .acceptInvitationByToken(inviteTokenParam)
      .then(async () => {
        setNotice({
          variant: 'success',
          title: 'Invitation accepted',
          text: 'You are now an active member of the company.',
        });
        setSearchParams({});
        await reload();
      })
      .catch((err) => {
        setNotice({ variant: 'error', title: 'Invitation error', text: err.message });
      });
  }, [inviteTokenParam, reload, setSearchParams]);

  const role = activeCompany?.membershipRole;
  const isOwner = role === 'owner';
  const canManageTeam = ['owner', 'company_admin'].includes(role);

  const handleInvite = async (event) => {
    event.preventDefault();
    const errMsg = validateEmail(inviteEmail);
    setInviteError(errMsg);
    if (errMsg || !activeCompany) return;

    setInviting(true);
    setNotice(null);
    try {
      await companyApi.inviteMember(activeCompany.id, {
        email: inviteEmail.trim(),
        role: inviteRole,
      });
      setInviteEmail('');
      setNotice({
        variant: 'success',
        title: 'Invitation sent',
        text: 'Single-use invitation token hashed and dispatched.',
      });
      await loadTeamAndInvites(activeCompany.id);
    } catch (err) {
      setNotice({ variant: 'error', title: 'Invite failed', text: err.message });
    } finally {
      setInviting(false);
    }
  };

  const handleRespondIncoming = async (invitationId, action) => {
    setActionLoading(true);
    setNotice(null);
    try {
      await companyApi.respondToInvitation(invitationId, action);
      setNotice({
        variant: 'success',
        title: action === 'accept' ? 'Joined company' : 'Invitation declined',
        text:
          action === 'accept'
            ? 'Your company membership is now active.'
            : 'The invitation has been rejected.',
      });
      await reload();
      await loadTeamAndInvites(activeCompany?.id);
    } catch (err) {
      setNotice({ variant: 'error', title: 'Action failed', text: err.message });
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!confirmModal || !activeCompany) return;
    setActionLoading(true);
    setNotice(null);
    try {
      if (confirmModal.type === 'remove_member') {
        await companyApi.removeMember(activeCompany.id, confirmModal.targetId);
        setNotice({ variant: 'success', title: 'Member removed', text: 'Access revoked cleanly.' });
      } else if (confirmModal.type === 'revoke_invite') {
        await companyApi.revokeInvitation(activeCompany.id, confirmModal.targetId);
        setNotice({ variant: 'success', title: 'Invitation revoked', text: 'Token invalidated.' });
      } else if (confirmModal.type === 'initiate_transfer') {
        await companyApi.initiateOwnershipTransfer(activeCompany.id, {
          toUserId: transferTargetUserId,
          reason: transferReason.trim(),
        });
        setTransferTargetUserId('');
        setTransferReason('');
        setNotice({
          variant: 'success',
          title: 'Ownership transfer initiated',
          text: 'The target member must accept the transfer to finalize ownership.',
        });
      }
      setConfirmModal(null);
      await loadTeamAndInvites(activeCompany.id);
    } catch (err) {
      setConfirmModal(null);
      setNotice({ variant: 'error', title: 'Operation blocked', text: err.message });
    } finally {
      setActionLoading(false);
    }
  };

  const handleRoleChange = async (membershipId, nextRole) => {
    if (!activeCompany) return;
    setNotice(null);
    try {
      await companyApi.updateMemberRole(activeCompany.id, membershipId, nextRole);
      setNotice({ variant: 'success', title: 'Role updated', text: `Updated role to ${nextRole}.` });
      await loadTeamAndInvites(activeCompany.id);
    } catch (err) {
      setNotice({ variant: 'error', title: 'Role change rejected', text: err.message });
    }
  };

  const handleTransferResponse = async (transferId, action) => {
    if (!activeCompany) return;
    setActionLoading(true);
    setNotice(null);
    try {
      await companyApi.respondOwnershipTransfer(activeCompany.id, transferId, action);
      setNotice({
        variant: 'success',
        title: `Ownership transfer ${action}ed`,
        text: action === 'accept' ? 'Company ownership has been transferred.' : 'Transfer updated.',
      });
      await reload();
      await loadTeamAndInvites(activeCompany.id);
    } catch (err) {
      setNotice({ variant: 'error', title: 'Transfer action failed', text: err.message });
    } finally {
      setActionLoading(false);
    }
  };

  const eligibleTransferTargets = teamData.members.filter(
    (m) => m.userId !== user?.id && m.role !== 'owner',
  );

  return (
    <>
      <PageHeader
        badge="Organization"
        badgeVariant="success"
        title="Team & Ownership Management"
        description="Manage company members, role permissions, invitations, and ownership transfers."
        actions={
          companies.length > 1 && (
            <Select
              id="team-company-switcher"
              aria-label="Select company"
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
            >
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.membershipRole})
                </option>
              ))}
            </Select>
          )
        }
      />

      {error && <AlertBanner variant="error">{error}</AlertBanner>}
      {notice && (
        <AlertBanner variant={notice.variant} title={notice.title}>
          {notice.text}
        </AlertBanner>
      )}

      {myInvitations.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Your Pending Company Invitations</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {myInvitations.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/20 bg-background/70 p-4"
              >
                <div>
                  <p className="text-sm font-semibold text-dark">{inv.companyName}</p>
                  <p className="text-xs text-dark/65">
                    Role: <strong>{inv.role}</strong> • Expires{' '}
                    {new Date(inv.expiresAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="success"
                    disabled={actionLoading}
                    onClick={() => handleRespondIncoming(inv.id, 'accept')}
                  >
                    <Check className="h-4 w-4" aria-hidden="true" />
                    Accept
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={actionLoading}
                    onClick={() => handleRespondIncoming(inv.id, 'reject')}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                    Decline
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {loading || teamLoading ? (
        <LoadingSkeleton rows={4} />
      ) : !activeCompany ? (
        <EmptyState
          icon={UsersRound}
          title="No company membership yet"
          description="Create a company profile or accept a pending company invitation above."
          actions={<Button to="/recruiter/company">Go to Company Profile</Button>}
        />
      ) : (
        <>
          {canManageTeam && (
            <Card>
              <CardHeader>
                <CardTitle>Invite Team Member</CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleInvite} noValidate className="grid gap-3 sm:grid-cols-12">
                  <div className="sm:col-span-6">
                    <Input
                      id="invite-email"
                      type="email"
                      label="Teammate Email"
                      placeholder="colleague@company.com"
                      value={inviteEmail}
                      onChange={(e) => {
                        setInviteEmail(e.target.value);
                        setInviteError('');
                      }}
                      error={inviteError}
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <Select
                      id="invite-role"
                      label="Role"
                      value={inviteRole}
                      onChange={(e) => setInviteRole(e.target.value)}
                    >
                      <option value="recruiter">Recruiter</option>
                      <option value="hiring_manager">Hiring Manager</option>
                      {isOwner && <option value="company_admin">Company Admin</option>}
                    </Select>
                  </div>
                  <div className="flex items-end sm:col-span-3">
                    <Button type="submit" loading={inviting} className="w-full">
                      <MailPlus className="h-4 w-4" aria-hidden="true" />
                      Send Invite
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader className="flex items-center justify-between">
              <CardTitle>Active Members ({teamData.members.length})</CardTitle>
              <Badge variant="neutral">Your Role: {role}</Badge>
            </CardHeader>
            <CardContent className="space-y-3">
              {teamData.members.map((member) => {
                const canChangeThisMember =
                  canManageTeam &&
                  member.role !== 'owner' &&
                  (isOwner || member.role !== 'company_admin');

                return (
                  <div
                    key={member.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dark/10 bg-background/40 p-4"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-dark">{member.name}</span>
                        <Badge variant={member.role === 'owner' ? 'primary' : 'neutral'}>
                          {member.role}
                        </Badge>
                      </div>
                      <p className="text-xs text-dark/65">{member.email}</p>
                    </div>

                    {canChangeThisMember && (
                      <div className="flex items-center gap-2">
                        <Select
                          id={`role-${member.id}`}
                          aria-label={`Change role for ${member.name}`}
                          value={member.role}
                          onChange={(e) => handleRoleChange(member.id, e.target.value)}
                        >
                          <option value="recruiter">recruiter</option>
                          <option value="hiring_manager">hiring_manager</option>
                          {isOwner && <option value="company_admin">company_admin</option>}
                        </Select>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() =>
                            setConfirmModal({
                              type: 'remove_member',
                              targetId: member.id,
                              title: 'Remove Team Member',
                              text: `Remove ${member.name} (${member.email}) from ${activeCompany.name}?`,
                            })
                          }
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </CardContent>
          </Card>

          {teamData.invitations.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Pending Invitations ({teamData.invitations.length})</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {teamData.invitations.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dark/10 p-4"
                  >
                    <div>
                      <p className="text-sm font-semibold text-dark">{inv.email}</p>
                      <p className="text-xs text-dark/65">
                        Role: {inv.role} • Expires {new Date(inv.expiresAt).toLocaleDateString()}
                      </p>
                    </div>
                    {canManageTeam && (isOwner || inv.role !== 'company_admin') && (
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={async () => {
                            try {
                              await companyApi.resendInvitation(activeCompany.id, inv.id);
                              setNotice({
                                variant: 'success',
                                title: 'Invitation resent',
                                text: `Issued a fresh token to ${inv.email}.`,
                              });
                              await loadTeamAndInvites(activeCompany.id);
                            } catch (err) {
                              setNotice({ variant: 'error', title: 'Resend failed', text: err.message });
                            }
                          }}
                        >
                          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                          Resend
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() =>
                            setConfirmModal({
                              type: 'revoke_invite',
                              targetId: inv.id,
                              title: 'Revoke Invitation',
                              text: `Revoke pending invitation for ${inv.email}?`,
                            })
                          }
                        >
                          Revoke
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {(isOwner || teamData.ownershipTransfers.length > 0) && (
            <Card>
              <CardHeader className="flex items-center gap-2">
                <ArrowRightLeft className="h-5 w-5 text-primary" aria-hidden="true" />
                <CardTitle>Ownership Transfer</CardTitle>
              </CardHeader>
              <CardContent className="space-y-5">
                {isOwner && eligibleTransferTargets.length > 0 && (
                  <div className="grid gap-3 rounded-xl border border-dark/10 bg-background/50 p-4 sm:grid-cols-12">
                    <div className="sm:col-span-5">
                      <Select
                        id="transfer-recipient"
                        label="Transfer Ownership To"
                        value={transferTargetUserId}
                        onChange={(e) => setTransferTargetUserId(e.target.value)}
                      >
                        <option value="">Select active member</option>
                        {eligibleTransferTargets.map((m) => (
                          <option key={m.userId} value={m.userId}>
                            {m.name} ({m.role})
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div className="sm:col-span-4">
                      <Input
                        id="transfer-reason"
                        label="Reason (Optional)"
                        placeholder="Handover note"
                        value={transferReason}
                        onChange={(e) => setTransferReason(e.target.value)}
                      />
                    </div>
                    <div className="flex items-end sm:col-span-3">
                      <Button
                        disabled={!transferTargetUserId}
                        onClick={() =>
                          setConfirmModal({
                            type: 'initiate_transfer',
                            title: 'Confirm Ownership Transfer',
                            text: 'Once accepted by the recipient, you will become Company Admin and they will become Owner.',
                          })
                        }
                        className="w-full"
                      >
                        Initiate Transfer
                      </Button>
                    </div>
                  </div>
                )}

                {teamData.ownershipTransfers.map((tr) => (
                  <div
                    key={tr.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dark/10 p-4 text-sm"
                  >
                    <div>
                      <p className="font-semibold text-dark">
                        {tr.fromUserEmail} &rarr; {tr.toUserEmail}
                      </p>
                      <p className="text-xs text-dark/65">
                        Status: <strong>{tr.status}</strong> {tr.reason ? `• ${tr.reason}` : ''}
                      </p>
                    </div>

                    {tr.status === 'pending' && (
                      <div className="flex gap-2">
                        {tr.toUserId === user?.id && (
                          <>
                            <Button
                              size="sm"
                              variant="success"
                              disabled={actionLoading}
                              onClick={() => handleTransferResponse(tr.id, 'accept')}
                            >
                              Accept Ownership
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={actionLoading}
                              onClick={() => handleTransferResponse(tr.id, 'reject')}
                            >
                              Reject
                            </Button>
                          </>
                        )}
                        {tr.fromUserId === user?.id && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={actionLoading}
                            onClick={() => handleTransferResponse(tr.id, 'cancel')}
                          >
                            Cancel
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </>
      )}

      <Modal
        open={Boolean(confirmModal)}
        onClose={() => setConfirmModal(null)}
        title={confirmModal?.title || 'Confirm Action'}
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirmModal(null)}>
              Cancel
            </Button>
            <Button variant="danger" loading={actionLoading} onClick={handleConfirmAction}>
              Confirm
            </Button>
          </>
        }
      >
        <p className="text-sm text-dark/75">{confirmModal?.text}</p>
      </Modal>
    </>
  );
}
