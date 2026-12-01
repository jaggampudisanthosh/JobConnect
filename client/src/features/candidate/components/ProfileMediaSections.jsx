import { Award, Download, FolderGit2, Image as ImageIcon, PlusCircle, RefreshCw, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  FileUploadField,
  Input,
  Modal,
  Textarea,
} from '../../../components/ui/index.js';
import {
  candidateMediaApi,
  downloadAuthorizedAsset,
  resolveApiAssetUrl,
} from '../../../services/apiClient.js';

function AuthenticatedImagePreview({ path, alt }) {
  const [src, setSrc] = useState('');

  useEffect(() => {
    if (!path) return;
    let active = true;
    let objUrl = '';
    fetch(resolveApiAssetUrl(path), { credentials: 'include' })
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (!active || !blob) return;
        objUrl = URL.createObjectURL(blob);
        setSrc(objUrl);
      })
      .catch(() => {});
    return () => {
      active = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [path]);

  if (!src) {
    return (
      <div className="flex h-24 w-full items-center justify-center rounded-lg bg-background text-dark/40">
        <ImageIcon className="h-5 w-5" aria-hidden="true" />
      </div>
    );
  }
  return <img src={src} alt={alt} className="h-24 w-full rounded-lg object-cover" />;
}

export function ProfileMediaSections({ profile, onReload, onNotice }) {
  const [projModalOpen, setProjModalOpen] = useState(false);
  const [projForm, setProjForm] = useState({
    title: '',
    description: '',
    technologies: '',
    projectUrl: '',
    repositoryUrl: '',
  });
  const [savingProj, setSavingProj] = useState(false);

  const [certModalOpen, setCertModalOpen] = useState(false);
  const [certForm, setCertForm] = useState({
    name: '',
    issuingOrganization: '',
    credentialId: '',
    credentialUrl: '',
  });
  const [savingCert, setSavingCert] = useState(false);

  const [uploadState, setUploadState] = useState({});
  const [confirmModal, setConfirmModal] = useState(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  const projects = profile?.projects || [];
  const certifications = profile?.certifications || [];

  const handleCreateProject = async (e) => {
    e.preventDefault();
    setSavingProj(true);
    onNotice(null);
    try {
      await candidateMediaApi.createProject({
        ...projForm,
        technologies: projForm.technologies
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      });
      setProjModalOpen(false);
      setProjForm({ title: '', description: '', technologies: '', projectUrl: '', repositoryUrl: '' });
      onNotice({ variant: 'success', title: 'Project added', text: 'You can now attach up to 5 showcase images.' });
      await onReload();
    } catch (err) {
      onNotice({ variant: 'error', title: 'Project creation failed', text: err.message });
    } finally {
      setSavingProj(false);
    }
  };

  const handleCreateCertification = async (e) => {
    e.preventDefault();
    setSavingCert(true);
    onNotice(null);
    try {
      await candidateMediaApi.createCertification(certForm);
      setCertModalOpen(false);
      setCertForm({ name: '', issuingOrganization: '', credentialId: '', credentialUrl: '' });
      onNotice({
        variant: 'success',
        title: 'Certification added',
        text: 'Attach a PDF, JPG, JPEG, or PNG credential file if desired.',
      });
      await onReload();
    } catch (err) {
      onNotice({ variant: 'error', title: 'Certification creation failed', text: err.message });
    } finally {
      setSavingCert(false);
    }
  };

  const runScopedUpload = async (key, fn, file) => {
    setUploadState((p) => ({
      ...p,
      [key]: { uploading: true, progress: 0, error: '', lastFile: file },
    }));
    onNotice(null);
    try {
      await fn((progress) =>
        setUploadState((p) => ({ ...p, [key]: { ...(p[key] || {}), uploading: true, progress } })),
      );
      setUploadState((p) => ({ ...p, [key]: { uploading: false, progress: 100, error: '', lastFile: null } }));
      await onReload();
    } catch (err) {
      setUploadState((p) => ({
        ...p,
        [key]: { uploading: false, progress: 0, error: err.message, lastFile: file },
      }));
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmModal) return;
    setConfirmLoading(true);
    onNotice(null);
    try {
      if (confirmModal.type === 'project') {
        await candidateMediaApi.deleteProject(confirmModal.id);
      } else if (confirmModal.type === 'project_image') {
        await candidateMediaApi.deleteProjectImage(confirmModal.projectId, confirmModal.assetId);
      } else if (confirmModal.type === 'certification') {
        await candidateMediaApi.deleteCertification(confirmModal.id);
      } else if (confirmModal.type === 'cert_file') {
        await candidateMediaApi.deleteCertificationFile(confirmModal.certId);
      }
      setConfirmModal(null);
      await onReload();
    } catch (err) {
      setConfirmModal(null);
      onNotice({ variant: 'error', title: 'Removal failed', text: err.message });
    } finally {
      setConfirmLoading(false);
    }
  };

  return (
    <>
      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <FolderGit2 className="h-5 w-5 text-primary" aria-hidden="true" />
            <CardTitle>Projects &amp; Portfolio Media ({projects.length})</CardTitle>
          </div>
          <Button size="sm" onClick={() => setProjModalOpen(true)}>
            <PlusCircle className="h-4 w-4" aria-hidden="true" />
            Add Project
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {projects.length === 0 ? (
            <EmptyState
              icon={FolderGit2}
              title="No projects added yet"
              description="Add academic or production projects and upload up to 5 showcase images (JPG, PNG, WEBP up to 5 MB each)."
              className="py-6"
            />
          ) : (
            projects.map((proj) => {
              const key = `proj-${proj.id}`;
              const st = uploadState[key] || {};
              const imgCount = proj.images?.length || 0;
              return (
                <div key={proj.id} className="space-y-4 rounded-xl border border-dark/10 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-display text-base font-bold text-dark">{proj.title}</h3>
                      <p className="mt-1 text-xs text-dark/75">{proj.description}</p>
                      {proj.technologies?.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {proj.technologies.map((tech) => (
                            <Badge key={tech} variant="neutral">
                              {tech}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={imgCount >= 5 ? 'warning' : 'primary'}>
                        {imgCount}/5 Images
                      </Badge>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setConfirmModal({
                            type: 'project',
                            id: proj.id,
                            label: `Remove project "${proj.title}" and all its images?`,
                          })
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>

                  {imgCount > 0 && (
                    <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
                      {proj.images.map((img) => {
                        const rKey = `replace-proj-${proj.id}-${img.assetId}`;
                        return (
                          <div
                            key={img.assetId}
                            className="space-y-2 rounded-xl border border-dark/10 bg-background/50 p-2 text-xs"
                          >
                            <AuthenticatedImagePreview path={img.downloadPath} alt={img.fileName} />
                            <p className="truncate font-medium text-dark" title={img.fileName}>
                              {img.fileName}
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-dark/15 px-2 py-1 text-[11px] font-semibold text-dark hover:bg-white">
                                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                                Replace
                                <input
                                  type="file"
                                  accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                                  className="sr-only"
                                  onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    e.target.value = '';
                                    if (!file) return;
                                    runScopedUpload(
                                      rKey,
                                      (onProgress) =>
                                        candidateMediaApi.replaceProjectImage(
                                          proj.id,
                                          img.assetId,
                                          file,
                                          { onProgress },
                                        ),
                                      file,
                                    );
                                  }}
                                />
                              </label>
                              <button
                                type="button"
                                className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                                onClick={() =>
                                  setConfirmModal({
                                    type: 'project_image',
                                    projectId: proj.id,
                                    assetId: img.assetId,
                                    label: `Remove image "${img.fileName}"?`,
                                  })
                                }
                              >
                                Delete
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {imgCount < 5 && (
                    <FileUploadField
                      id={`upload-proj-img-${proj.id}`}
                      label="Attach Project Screenshot / Image"
                      hint="JPG, JPEG, PNG, or WEBP • Max 5 MB per image • Up to 5 images per project"
                      accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                      allowedExtensions={['.jpg', '.jpeg', '.png', '.webp']}
                      uploading={Boolean(st.uploading)}
                      progress={st.progress || 0}
                      error={st.error || ''}
                      lastFailedFileName={st.lastFile?.name || ''}
                      onSelectFile={(file) =>
                        runScopedUpload(
                          key,
                          (onProgress) =>
                            candidateMediaApi.uploadProjectImage(proj.id, file, { onProgress }),
                          file,
                        )
                      }
                      onRetry={() =>
                        st.lastFile &&
                        runScopedUpload(
                          key,
                          (onProgress) =>
                            candidateMediaApi.uploadProjectImage(proj.id, st.lastFile, { onProgress }),
                          st.lastFile,
                        )
                      }
                      buttonLabel="Upload Project Image"
                    />
                  )}
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Award className="h-5 w-5 text-primary" aria-hidden="true" />
            <CardTitle>Certifications &amp; Credentials ({certifications.length})</CardTitle>
          </div>
          <Button size="sm" onClick={() => setCertModalOpen(true)}>
            <PlusCircle className="h-4 w-4" aria-hidden="true" />
            Add Certification
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {certifications.length === 0 ? (
            <EmptyState
              icon={Award}
              title="No certifications added yet"
              description="Add verified certifications and attach PDF, JPG, JPEG, or PNG credential files (max 5 MB)."
              className="py-6"
            />
          ) : (
            certifications.map((cert) => {
              const key = `cert-${cert.id}`;
              const st = uploadState[key] || {};
              return (
                <div key={cert.id} className="space-y-3 rounded-xl border border-dark/10 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-display text-base font-bold text-dark">{cert.name}</h3>
                      <p className="text-xs text-dark/70">
                        {cert.issuingOrganization}
                        {cert.credentialId ? ` • ID: ${cert.credentialId}` : ''}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setConfirmModal({
                          type: 'certification',
                          id: cert.id,
                          label: `Remove certification "${cert.name}"?`,
                        })
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>

                  {cert.certificateFile && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-background/70 p-3 text-xs">
                      <span className="font-semibold text-dark">
                        Attached: {cert.certificateFile.fileName}
                      </span>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            downloadAuthorizedAsset(cert.certificateFile.downloadPath, {
                              fallbackName: cert.certificateFile.fileName,
                            }).catch((err) =>
                              onNotice({ variant: 'error', title: 'Download failed', text: err.message }),
                            )
                          }
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          Download
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setConfirmModal({
                              type: 'cert_file',
                              certId: cert.id,
                              label: `Remove certificate file "${cert.certificateFile.fileName}"?`,
                            })
                          }
                        >
                          Remove File
                        </Button>
                      </div>
                    </div>
                  )}

                  <FileUploadField
                    id={`upload-cert-${cert.id}`}
                    label={cert.certificateFile ? 'Replace Certificate File' : 'Upload Certificate File'}
                    hint="PDF, JPG, JPEG, or PNG • Max 5 MB"
                    accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                    allowedExtensions={['.pdf', '.jpg', '.jpeg', '.png']}
                    uploading={Boolean(st.uploading)}
                    progress={st.progress || 0}
                    error={st.error || ''}
                    lastFailedFileName={st.lastFile?.name || ''}
                    onSelectFile={(file) =>
                      runScopedUpload(
                        key,
                        (onProgress) =>
                          candidateMediaApi.uploadCertificationFile(cert.id, file, { onProgress }),
                        file,
                      )
                    }
                    onRetry={() =>
                      st.lastFile &&
                      runScopedUpload(
                        key,
                        (onProgress) =>
                          candidateMediaApi.uploadCertificationFile(cert.id, st.lastFile, { onProgress }),
                        st.lastFile,
                      )
                    }
                    buttonLabel={cert.certificateFile ? 'Replace Certificate' : 'Upload Certificate'}
                  />
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      <Modal
        open={projModalOpen}
        onClose={() => setProjModalOpen(false)}
        title="Add Portfolio Project"
      >
        <form onSubmit={handleCreateProject} className="space-y-3">
          <Input
            id="proj-title"
            label="Project Title"
            required
            value={projForm.title}
            onChange={(e) => setProjForm((p) => ({ ...p, title: e.target.value }))}
          />
          <Textarea
            id="proj-desc"
            label="Description"
            required
            rows={3}
            value={projForm.description}
            onChange={(e) => setProjForm((p) => ({ ...p, description: e.target.value }))}
          />
          <Input
            id="proj-tech"
            label="Technologies (comma-separated)"
            placeholder="React, Node.js, MongoDB"
            value={projForm.technologies}
            onChange={(e) => setProjForm((p) => ({ ...p, technologies: e.target.value }))}
          />
          <Input
            id="proj-url"
            type="url"
            label="Live URL (Optional)"
            value={projForm.projectUrl}
            onChange={(e) => setProjForm((p) => ({ ...p, projectUrl: e.target.value }))}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setProjModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={savingProj}>
              Save Project
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={certModalOpen}
        onClose={() => setCertModalOpen(false)}
        title="Add Certification"
      >
        <form onSubmit={handleCreateCertification} className="space-y-3">
          <Input
            id="cert-name"
            label="Certification Name"
            required
            value={certForm.name}
            onChange={(e) => setCertForm((p) => ({ ...p, name: e.target.value }))}
          />
          <Input
            id="cert-org"
            label="Issuing Organization"
            required
            value={certForm.issuingOrganization}
            onChange={(e) => setCertForm((p) => ({ ...p, issuingOrganization: e.target.value }))}
          />
          <Input
            id="cert-id"
            label="Credential ID (Optional)"
            value={certForm.credentialId}
            onChange={(e) => setCertForm((p) => ({ ...p, credentialId: e.target.value }))}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setCertModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={savingCert}>
              Save Certification
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(confirmModal)}
        onClose={() => setConfirmModal(null)}
        title="Confirm Removal"
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirmModal(null)}>
              Cancel
            </Button>
            <Button variant="danger" loading={confirmLoading} onClick={handleConfirmDelete}>
              Confirm Delete
            </Button>
          </>
        }
      >
        <p className="text-sm text-dark/75">{confirmModal?.label}</p>
      </Modal>
    </>
  );
}
