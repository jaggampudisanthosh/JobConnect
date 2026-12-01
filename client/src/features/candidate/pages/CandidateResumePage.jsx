import {
  Archive,
  CheckCircle2,
  Download,
  FileLock2,
  RefreshCw,
  ShieldCheck,
  Star,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  FileUploadField,
  LoadingSkeleton,
  Modal,
  PageHeader,
} from '../../../components/ui/index.js';
import { candidateMediaApi, downloadAuthorizedAsset } from '../../../services/apiClient.js';

const formatFileSize = (bytes) => {
  if (!bytes) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

export function CandidateResumePage() {
  const [resumes, setResumes] = useState([]);
  const [cloudinaryConfigured, setCloudinaryConfigured] = useState(true);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState(null);

  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [uploadError, setUploadError] = useState('');
  const [lastFailedFile, setLastFailedFile] = useState(null);

  const [replaceTarget, setReplaceTarget] = useState(null);
  const [replaceFile, setReplaceFile] = useState(null);
  const [replacing, setReplacing] = useState(false);
  const replaceInputRef = useRef(null);

  const [confirmAction, setConfirmAction] = useState(null);
  const [acting, setActing] = useState(false);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const data = await candidateMediaApi.listResumes();
      setResumes(data.resumes || []);
      setCloudinaryConfigured(data.cloudinaryConfigured !== false);
    } catch (err) {
      setNotice({ variant: 'error', title: 'Failed to load resumes', text: err.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    candidateMediaApi
      .listResumes()
      .then((data) => {
        if (!active) return;
        setResumes(data.resumes || []);
        setCloudinaryConfigured(data.cloudinaryConfigured !== false);
      })
      .catch((err) => {
        if (active) {
          setNotice({ variant: 'error', title: 'Failed to load resumes', text: err.message });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const performUpload = async (file) => {
    setUploading(true);
    setProgress(0);
    setUploadError('');
    setNotice(null);
    try {
      const res = await candidateMediaApi.uploadResume(file, {
        setAsDefault: true,
        onProgress: setProgress,
      });
      setLastFailedFile(null);
      setNotice({
        variant: 'success',
        title: `Resume v${res.resume.version} uploaded`,
        text: `${res.resume.fileName} is active and ready for job applications.`,
      });
      await reload();
    } catch (err) {
      setLastFailedFile(file);
      setUploadError(err.message);
    } finally {
      setUploading(false);
    }
  };

  const handleSetDefault = async (resume) => {
    setActing(true);
    setNotice(null);
    try {
      await candidateMediaApi.setDefaultResume(resume.id);
      setNotice({
        variant: 'success',
        title: 'Default resume updated',
        text: `${resume.fileName} (v${resume.version}) is now your default application resume.`,
      });
      await reload();
    } catch (err) {
      setNotice({ variant: 'error', title: 'Unable to set default', text: err.message });
    } finally {
      setActing(false);
    }
  };

  const handleReplaceConfirm = async () => {
    if (!replaceTarget || !replaceFile) return;
    setReplacing(true);
    setNotice(null);
    try {
      const res = await candidateMediaApi.replaceResume(replaceTarget.id, replaceFile);
      setReplaceTarget(null);
      setReplaceFile(null);
      setNotice({
        variant: 'success',
        title: `Replaced with v${res.resume.version}`,
        text: 'Previous version was archived safely without altering past application snapshots.',
      });
      await reload();
    } catch (err) {
      setNotice({ variant: 'error', title: 'Replace failed', text: err.message });
    } finally {
      setReplacing(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!confirmAction) return;
    setActing(true);
    setNotice(null);
    try {
      if (confirmAction.type === 'archive') {
        await candidateMediaApi.archiveResume(confirmAction.resume.id);
        setNotice({
          variant: 'success',
          title: 'Resume archived',
          text: `${confirmAction.resume.fileName} moved to archive. Historical application snapshots stay intact.`,
        });
      } else {
        await candidateMediaApi.deleteResume(confirmAction.resume.id);
        setNotice({
          variant: 'success',
          title: 'Resume deleted',
          text: `${confirmAction.resume.fileName} was permanently removed from cloud storage.`,
        });
      }
      setConfirmAction(null);
      await reload();
    } catch (err) {
      setConfirmAction(null);
      setNotice({ variant: 'error', title: 'Action blocked', text: err.message });
    } finally {
      setActing(false);
    }
  };

  const handleDownload = async (resume) => {
    try {
      await downloadAuthorizedAsset(resume.downloadPath, { fallbackName: resume.fileName });
    } catch (err) {
      setNotice({ variant: 'error', title: 'Download failed', text: err.message });
    }
  };

  const activeResumes = resumes.filter((r) => r.isActive);
  const archivedResumes = resumes.filter((r) => !r.isActive);

  return (
    <>
      <PageHeader
        badge="Private Resume Vault"
        badgeVariant="success"
        title="Resume Management"
        description="Upload PDF or DOCX resumes (max 5 MB) to private Cloudinary storage with version control and snapshot preservation."
      />

      {!cloudinaryConfigured && (
        <AlertBanner variant="warning" title="Cloudinary Credentials Pending in server/.env">
          Backend upload validation and authorization endpoints are active, but live binary uploads
          require <code>CLOUDINARY_CLOUD_NAME</code>, <code>CLOUDINARY_API_KEY</code>, and{' '}
          <code>CLOUDINARY_API_SECRET</code> in <code>server/.env</code>.
        </AlertBanner>
      )}

      {notice && (
        <AlertBanner variant={notice.variant} title={notice.title}>
          {notice.text}
        </AlertBanner>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Upload New Resume</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <FileUploadField
              id="resume-file-input"
              label="Private Resume Upload"
              hint="Accepted formats: PDF (.pdf) or Word (.docx) • Max size: 5 MB"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              allowedExtensions={['.pdf', '.docx']}
              uploading={uploading}
              progress={progress}
              error={uploadError}
              lastFailedFileName={lastFailedFile?.name || ''}
              onSelectFile={performUpload}
              onRetry={() => lastFailedFile && performUpload(lastFailedFile)}
              buttonLabel="Select PDF / DOCX & Upload"
            />

            <div className="flex items-start gap-2.5 rounded-xl bg-background p-3.5 text-xs text-dark/75">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
              <span>
                Files are stored as authenticated Cloudinary assets and delivered strictly via
                authorized backend streams. Submitting an application freezes an immutable snapshot
                of your chosen resume version.
              </span>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-6 lg:col-span-7">
          <Card>
            <CardHeader>
              <CardTitle>Active Resumes ({activeResumes.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {loading ? (
                <LoadingSkeleton rows={3} />
              ) : activeResumes.length === 0 ? (
                <EmptyState
                  icon={FileLock2}
                  title="No active resumes"
                  description="Upload a PDF or DOCX resume to unlock job applications."
                  className="py-6"
                />
              ) : (
                activeResumes.map((resume) => (
                  <div
                    key={resume.id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-dark/10 p-4 sm:flex-row sm:items-center"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-dark">{resume.fileName}</span>
                        <Badge variant="neutral">v{resume.version}</Badge>
                        {resume.isDefault && (
                          <Badge variant="success">
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            Default
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-dark/65">
                        {formatFileSize(resume.sizeBytes)} • Uploaded{' '}
                        {new Date(resume.createdAt).toLocaleDateString()}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" onClick={() => handleDownload(resume)}>
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        Download
                      </Button>
                      {!resume.isDefault && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={acting}
                          onClick={() => handleSetDefault(resume)}
                        >
                          <Star className="h-3.5 w-3.5" aria-hidden="true" />
                          Set Default
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setReplaceTarget(resume);
                          setReplaceFile(null);
                        }}
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        Replace
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setConfirmAction({ type: 'archive', resume })}
                      >
                        <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                        Archive
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => setConfirmAction({ type: 'delete', resume })}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Delete
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {archivedResumes.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Archived Versions ({archivedResumes.length})</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {archivedResumes.map((resume) => (
                  <div
                    key={resume.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dark/10 bg-background/50 p-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-dark">
                        {resume.fileName} (v{resume.version})
                      </p>
                      <p className="text-dark/60">
                        Archived{' '}
                        {resume.archivedAt
                          ? new Date(resume.archivedAt).toLocaleDateString()
                          : 'previously'}{' '}
                        • {formatFileSize(resume.sizeBytes)}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" onClick={() => handleDownload(resume)}>
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        Download
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setConfirmAction({ type: 'delete', resume })}
                      >
                        Delete
                      </Button>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      <Modal
        open={Boolean(replaceTarget)}
        onClose={() => setReplaceTarget(null)}
        title={`Replace "${replaceTarget?.fileName || ''}" (v${replaceTarget?.version || 1})?`}
        description="Replacing archives the current version without corrupting previously submitted application snapshots."
        footer={
          <>
            <Button variant="outline" onClick={() => setReplaceTarget(null)}>
              Cancel
            </Button>
            <Button loading={replacing} disabled={!replaceFile} onClick={handleReplaceConfirm}>
              Confirm Replace
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <p className="text-dark/75">Select a new PDF or DOCX file (max 5 MB):</p>
          <input
            ref={replaceInputRef}
            type="file"
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            onChange={(e) => setReplaceFile(e.target.files?.[0] || null)}
            className="block w-full text-xs text-dark file:mr-3 file:rounded-lg file:border-0 file:bg-primary/10 file:px-3 file:py-2 file:font-semibold file:text-primary"
          />
          {replaceFile && (
            <p className="font-semibold text-dark">
              Selected: {replaceFile.name} ({formatFileSize(replaceFile.size)})
            </p>
          )}
        </div>
      </Modal>

      <Modal
        open={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        title={
          confirmAction?.type === 'delete'
            ? `Permanently delete "${confirmAction?.resume?.fileName}"?`
            : `Archive "${confirmAction?.resume?.fileName}"?`
        }
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirmAction(null)}>
              Cancel
            </Button>
            <Button
              variant={confirmAction?.type === 'delete' ? 'danger' : 'primary'}
              loading={acting}
              onClick={handleConfirmAction}
            >
              Confirm
            </Button>
          </>
        }
      >
        <p className="text-sm text-dark/75">
          {confirmAction?.type === 'delete'
            ? 'Unreferenced resumes are permanently removed from database and cloud storage. Resumes linked to any application are protected and must be archived instead.'
            : 'Archiving hides this resume from new applications while preserving all submitted application snapshots.'}
        </p>
      </Modal>
    </>
  );
}
