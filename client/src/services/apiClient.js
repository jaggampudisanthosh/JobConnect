const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export const getSocketOrigin = () => {
  try {
    return new URL(API_BASE_URL, window.location.origin).origin;
  } catch {
    return window.location.origin;
  }
};

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const SKIP_REFRESH_PATHS = new Set([
  '/auth/login',
  '/auth/refresh',
  '/auth/logout',
  '/auth/register/candidate',
  '/auth/register/recruiter',
  '/auth/verify-email',
  '/auth/resend-verification',
  '/auth/forgot-password',
  '/auth/reset-password',
]);

let inMemoryCsrfToken = null;
let csrfPromise = null;
let refreshPromise = null;
let unauthorizedHandler = null;

export class ApiError extends Error {
  constructor(message, status = 500, code = 'API_ERROR') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export const registerUnauthorizedHandler = (handler) => {
  unauthorizedHandler = handler;
};

export const clearInMemoryCsrfToken = () => {
  inMemoryCsrfToken = null;
};

const fetchCsrfToken = async () => {
  if (inMemoryCsrfToken) return inMemoryCsrfToken;
  if (!csrfPromise) {
    csrfPromise = fetch(`${API_BASE_URL}/auth/csrf-token`, {
      method: 'GET',
      credentials: 'include',
    })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.csrfToken) {
          throw new ApiError('Unable to initialize CSRF protection.', res.status, 'CSRF_FETCH_ERROR');
        }
        inMemoryCsrfToken = data.csrfToken;
        return inMemoryCsrfToken;
      })
      .finally(() => {
        csrfPromise = null;
      });
  }
  return csrfPromise;
};

const attemptAccessRefresh = async () => {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const csrfToken = await fetchCsrfToken();
      const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
      });
      if (!res.ok) {
        return false;
      }
      return true;
    })()
      .catch(() => false)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
};

export async function apiRequest(endpoint, options = {}, _retryState = {}) {
  const normalizedPath = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const method = (options.method || 'GET').toUpperCase();
  const headers = {
    'Content-Type': 'application/json',
    ...options.headers,
  };

  if (MUTATING_METHODS.has(method)) {
    headers['X-CSRF-Token'] = await fetchCsrfToken();
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${normalizedPath}`, {
      ...options,
      method,
      credentials: 'include',
      headers,
    });
  } catch {
    throw new ApiError('Unable to reach the JobConnect server. Please verify the API is running.', 0, 'NETWORK_ERROR');
  }

  const data = await response.json().catch(() => null);

  if (response.status === 403 && data?.error?.code === 'CSRF_INVALID' && !_retryState.csrfRetried) {
    inMemoryCsrfToken = null;
    return apiRequest(endpoint, options, { ..._retryState, csrfRetried: true });
  }

  if (
    response.status === 401 &&
    !SKIP_REFRESH_PATHS.has(normalizedPath) &&
    !_retryState.refreshRetried
  ) {
    const refreshed = await attemptAccessRefresh();
    if (refreshed) {
      return apiRequest(endpoint, options, { ..._retryState, refreshRetried: true });
    }
    unauthorizedHandler?.();
  }

  if (!response.ok) {
    const message = data?.error?.message || `Request failed with status ${response.status}`;
    const code = data?.error?.code || 'API_ERROR';
    throw new ApiError(message, response.status, code);
  }

  return data;
}

export const resolveApiAssetUrl = (path) => {
  if (!path) return '';
  const clean = path.startsWith('/api/') ? path.slice(4) : path;
  return `${API_BASE_URL}${clean.startsWith('/') ? clean : `/${clean}`}`;
};

export async function uploadMultipart(endpoint, formData, { onProgress } = {}, _retryState = {}) {
  const normalizedPath = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const csrfToken = await fetchCsrfToken();

  const sendXhr = () =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${API_BASE_URL}${normalizedPath}`, true);
      xhr.withCredentials = true;
      xhr.setRequestHeader('X-CSRF-Token', csrfToken);

      if (typeof onProgress === 'function') {
        xhr.upload.onprogress = (evt) => {
          if (evt.lengthComputable && evt.total > 0) {
            onProgress(Math.min(99, Math.round((evt.loaded / evt.total) * 100)));
          }
        };
      }

      xhr.onload = () => {
        let data;
        try {
          data = xhr.responseText ? JSON.parse(xhr.responseText) : null;
        } catch {
          data = null;
        }
        resolve({ status: xhr.status, data });
      };

      xhr.onerror = () => {
        reject(
          new ApiError(
            'Network error while uploading file. Please check your connection and retry.',
            0,
            'NETWORK_ERROR',
          ),
        );
      };

      xhr.send(formData);
    });

  const { status, data } = await sendXhr();

  if (status === 403 && data?.error?.code === 'CSRF_INVALID' && !_retryState.csrfRetried) {
    inMemoryCsrfToken = null;
    return uploadMultipart(endpoint, formData, { onProgress }, { ..._retryState, csrfRetried: true });
  }

  if (status === 401 && !_retryState.refreshRetried) {
    const refreshed = await attemptAccessRefresh();
    if (refreshed) {
      return uploadMultipart(
        endpoint,
        formData,
        { onProgress },
        { ..._retryState, refreshRetried: true },
      );
    }
    unauthorizedHandler?.();
  }

  if (status < 200 || status >= 300) {
    throw new ApiError(
      data?.error?.message || `Upload failed with status ${status}`,
      status,
      data?.error?.code || 'UPLOAD_ERROR',
    );
  }

  onProgress?.(100);
  return data;
}

export async function downloadAuthorizedAsset(path, { fallbackName = 'document', openInNewTab = false } = {}, _retryState = {}) {
  const url = resolveApiAssetUrl(path);
  let res;
  try {
    res = await fetch(url, { method: 'GET', credentials: 'include' });
  } catch {
    throw new ApiError('Unable to download file from server.', 0, 'NETWORK_ERROR');
  }

  if (res.status === 401 && !_retryState.refreshRetried) {
    const refreshed = await attemptAccessRefresh();
    if (refreshed) {
      return downloadAuthorizedAsset(
        path,
        { fallbackName, openInNewTab },
        { ..._retryState, refreshRetried: true },
      );
    }
    unauthorizedHandler?.();
  }

  if (!res.ok) {
    const errJson = await res.json().catch(() => null);
    throw new ApiError(
      errJson?.error?.message || `Unable to retrieve asset (status ${res.status}).`,
      res.status,
      errJson?.error?.code || 'ASSET_DOWNLOAD_ERROR',
    );
  }

  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const disp = res.headers.get('content-disposition') || '';
  const match = disp.match(/filename="([^"]+)"/);
  const fileName = match ? match[1] : fallbackName;

  if (openInNewTab) {
    window.open(objectUrl, '_blank', 'noopener,noreferrer');
  } else {
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  setTimeout(() => URL.revokeObjectURL(objectUrl), 15000);
  return { fileName };
}

export const authApi = {
  getCsrfToken: () => fetchCsrfToken(),
  registerCandidate: (payload) =>
    apiRequest('/auth/register/candidate', { method: 'POST', body: JSON.stringify(payload) }),
  registerRecruiter: (payload) =>
    apiRequest('/auth/register/recruiter', { method: 'POST', body: JSON.stringify(payload) }),
  verifyEmail: (payload) =>
    apiRequest('/auth/verify-email', { method: 'POST', body: JSON.stringify(payload) }),
  resendVerification: (payload) =>
    apiRequest('/auth/resend-verification', { method: 'POST', body: JSON.stringify(payload) }),
  login: (payload) =>
    apiRequest('/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  logout: () => apiRequest('/auth/logout', { method: 'POST' }),
  refresh: () => apiRequest('/auth/refresh', { method: 'POST' }),
  forgotPassword: (payload) =>
    apiRequest('/auth/forgot-password', { method: 'POST', body: JSON.stringify(payload) }),
  resetPassword: (payload) =>
    apiRequest('/auth/reset-password', { method: 'POST', body: JSON.stringify(payload) }),
  getMe: () => apiRequest('/auth/me', { method: 'GET' }),
};

export const companyApi = {
  listMine: () => apiRequest('/companies/mine', { method: 'GET' }),
  create: (payload) =>
    apiRequest('/companies', { method: 'POST', body: JSON.stringify(payload) }),
  get: (companyId) => apiRequest(`/companies/${companyId}`, { method: 'GET' }),
  update: (companyId, payload) =>
    apiRequest(`/companies/${companyId}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  getVerification: (companyId) =>
    apiRequest(`/companies/${companyId}/verification`, { method: 'GET' }),
  submitVerification: (companyId, payload) =>
    apiRequest(`/companies/${companyId}/verification-requests`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getTeam: (companyId) => apiRequest(`/companies/${companyId}/team`, { method: 'GET' }),
  inviteMember: (companyId, payload) =>
    apiRequest(`/companies/${companyId}/invitations`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  resendInvitation: (companyId, invitationId) =>
    apiRequest(`/companies/${companyId}/invitations/${invitationId}/resend`, {
      method: 'POST',
    }),
  revokeInvitation: (companyId, invitationId) =>
    apiRequest(`/companies/${companyId}/invitations/${invitationId}`, {
      method: 'DELETE',
    }),
  listMyInvitations: () => apiRequest('/companies/invitations/mine', { method: 'GET' }),
  acceptInvitationByToken: (token) =>
    apiRequest('/companies/invitations/accept', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),
  respondToInvitation: (invitationId, action) =>
    apiRequest(`/companies/invitations/${invitationId}/respond`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    }),
  updateMemberRole: (companyId, membershipId, role) =>
    apiRequest(`/companies/${companyId}/members/${membershipId}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }),
  removeMember: (companyId, membershipId) =>
    apiRequest(`/companies/${companyId}/members/${membershipId}`, { method: 'DELETE' }),
  initiateOwnershipTransfer: (companyId, payload) =>
    apiRequest(`/companies/${companyId}/ownership-transfers`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  respondOwnershipTransfer: (companyId, transferId, action) =>
    apiRequest(`/companies/${companyId}/ownership-transfers/${transferId}/respond`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    }),
  uploadLogo: (companyId, file, { onProgress } = {}) => {
    const fd = new FormData();
    fd.append('file', file);
    return uploadMultipart(`/companies/${companyId}/logo`, fd, { onProgress });
  },
  deleteLogo: (companyId) =>
    apiRequest(`/companies/${companyId}/logo`, { method: 'DELETE' }),
  uploadVerificationDocument: (companyId, file, { onProgress } = {}) => {
    const fd = new FormData();
    fd.append('file', file);
    return uploadMultipart(`/companies/${companyId}/verification-documents`, fd, { onProgress });
  },
  listAppeals: (companyId) =>
    apiRequest(`/companies/${companyId}/appeals`, { method: 'GET' }),
  submitAppeal: (companyId, payload) =>
    apiRequest(`/companies/${companyId}/appeals`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  requestLateAppeal: (companyId, payload) =>
    apiRequest(`/companies/${companyId}/late-appeals`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

export const adminCompanyApi = {
  listCompanies: (status = '') =>
    apiRequest(
      status ? `/admin/companies?status=${encodeURIComponent(status)}` : '/admin/companies',
      { method: 'GET' },
    ),
  getCompanyDetails: (companyId) =>
    apiRequest(`/admin/companies/${companyId}`, { method: 'GET' }),
  reviewVerificationRequest: (requestId, payload) =>
    apiRequest(`/admin/verification-requests/${requestId}/review`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  suspendCompany: (companyId, payload) =>
    apiRequest(`/admin/companies/${companyId}/suspend`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
};

export const publicJobsApi = {
  search: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([key, val]) => {
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        qs.set(key, String(val).trim());
      }
    });
    const query = qs.toString();
    return apiRequest(query ? `/jobs?${query}` : '/jobs', { method: 'GET' });
  },
  getById: (jobId) => apiRequest(`/jobs/${jobId}`, { method: 'GET' }),
};

export const recruiterJobsApi = {
  list: (companyId, status = '') =>
    apiRequest(
      status
        ? `/companies/${companyId}/jobs?status=${encodeURIComponent(status)}`
        : `/companies/${companyId}/jobs`,
      { method: 'GET' },
    ),
  getDetails: (companyId, jobId) =>
    apiRequest(`/companies/${companyId}/jobs/${jobId}`, { method: 'GET' }),
  createDraft: (companyId, payload) =>
    apiRequest(`/companies/${companyId}/jobs`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  update: (companyId, jobId, payload) =>
    apiRequest(`/companies/${companyId}/jobs/${jobId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  submit: (companyId, jobId) =>
    apiRequest(`/companies/${companyId}/jobs/${jobId}/submit`, { method: 'POST' }),
  close: (companyId, jobId) =>
    apiRequest(`/companies/${companyId}/jobs/${jobId}/close`, { method: 'POST' }),
};

export const adminJobsApi = {
  list: (status = '', q = '') =>
    apiRequest(`/admin/jobs${toQueryString({ status, q })}`, {
      method: 'GET',
    }),
  getDetails: (jobId) => apiRequest(`/admin/jobs/${jobId}`, { method: 'GET' }),
  review: (jobId, payload) =>
    apiRequest(`/admin/jobs/${jobId}/review`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  moderate: (jobId, payload) =>
    apiRequest(`/admin/jobs/${jobId}/moderate`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  listEditRequests: (status = 'pending') =>
    apiRequest(`/admin/job-edit-requests?status=${encodeURIComponent(status)}`, {
      method: 'GET',
    }),
  reviewEditRequest: (requestId, payload) =>
    apiRequest(`/admin/job-edit-requests/${requestId}/review`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  closeExpired: () => apiRequest('/admin/jobs/close-expired', { method: 'POST' }),
};

const toQueryString = (params = {}) => {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([key, val]) => {
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      qs.set(key, String(val).trim());
    }
  });
  const str = qs.toString();
  return str ? `?${str}` : '';
};

export const candidateApplicationsApi = {
  listResumes: () => apiRequest('/applications/resumes', { method: 'GET' }),
  prepare: (jobId) => apiRequest(`/applications/prepare/${jobId}`, { method: 'GET' }),
  apply: (payload) =>
    apiRequest('/applications', { method: 'POST', body: JSON.stringify(payload) }),
  listMine: (params = {}) =>
    apiRequest(`/applications/mine${toQueryString(params)}`, { method: 'GET' }),
  getDetails: (applicationId) => apiRequest(`/applications/${applicationId}`, { method: 'GET' }),
  withdraw: (applicationId, reason = '') =>
    apiRequest(`/applications/${applicationId}/withdraw`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
};

export const recruiterApplicationsApi = {
  assignHiringManagers: (companyId, jobId, hiringManagerIds) =>
    apiRequest(`/companies/${companyId}/jobs/${jobId}/hiring-managers`, {
      method: 'PATCH',
      body: JSON.stringify({ hiringManagerIds }),
    }),
  list: (companyId, params = {}) =>
    apiRequest(`/companies/${companyId}/applications${toQueryString(params)}`, {
      method: 'GET',
    }),
  getDetails: (companyId, applicationId) =>
    apiRequest(`/companies/${companyId}/applications/${applicationId}`, { method: 'GET' }),
  getAuthorizedResume: (companyId, applicationId) =>
    apiRequest(`/companies/${companyId}/applications/${applicationId}/resume`, { method: 'GET' }),
  updateStatus: (companyId, applicationId, payload) =>
    apiRequest(`/companies/${companyId}/applications/${applicationId}/status`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  saveReview: (companyId, applicationId, payload) =>
    apiRequest(`/companies/${companyId}/applications/${applicationId}/reviews`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

export const candidateMediaApi = {
  getProfile: () => apiRequest('/candidate/profile', { method: 'GET' }),
  updateProfile: (payload) =>
    apiRequest('/candidate/profile', { method: 'PATCH', body: JSON.stringify(payload) }),
  listResumes: () => apiRequest('/candidate/resumes', { method: 'GET' }),
  uploadResume: (file, { setAsDefault = true, onProgress } = {}) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('setAsDefault', String(setAsDefault));
    return uploadMultipart('/candidate/resumes', fd, { onProgress });
  },
  setDefaultResume: (resumeId) =>
    apiRequest(`/candidate/resumes/${resumeId}/default`, { method: 'PATCH' }),
  replaceResume: (resumeId, file, { onProgress } = {}) => {
    const fd = new FormData();
    fd.append('file', file);
    return uploadMultipart(`/candidate/resumes/${resumeId}/replace`, fd, { onProgress });
  },
  archiveResume: (resumeId) =>
    apiRequest(`/candidate/resumes/${resumeId}/archive`, { method: 'POST' }),
  deleteResume: (resumeId) =>
    apiRequest(`/candidate/resumes/${resumeId}`, { method: 'DELETE' }),
  createProject: (payload) =>
    apiRequest('/candidate/projects', { method: 'POST', body: JSON.stringify(payload) }),
  updateProject: (projectId, payload) =>
    apiRequest(`/candidate/projects/${projectId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteProject: (projectId) =>
    apiRequest(`/candidate/projects/${projectId}`, { method: 'DELETE' }),
  uploadProjectImage: (projectId, file, { onProgress } = {}) => {
    const fd = new FormData();
    fd.append('file', file);
    return uploadMultipart(`/candidate/projects/${projectId}/images`, fd, { onProgress });
  },
  replaceProjectImage: (projectId, assetId, file, { onProgress } = {}) => {
    const fd = new FormData();
    fd.append('file', file);
    return uploadMultipart(`/candidate/projects/${projectId}/images/${assetId}/replace`, fd, {
      onProgress,
    });
  },
  deleteProjectImage: (projectId, assetId) =>
    apiRequest(`/candidate/projects/${projectId}/images/${assetId}`, { method: 'DELETE' }),
  createCertification: (payload) =>
    apiRequest('/candidate/certifications', { method: 'POST', body: JSON.stringify(payload) }),
  updateCertification: (certId, payload) =>
    apiRequest(`/candidate/certifications/${certId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteCertification: (certId) =>
    apiRequest(`/candidate/certifications/${certId}`, { method: 'DELETE' }),
  uploadCertificationFile: (certId, file, { onProgress } = {}) => {
    const fd = new FormData();
    fd.append('file', file);
    return uploadMultipart(`/candidate/certifications/${certId}/file`, fd, { onProgress });
  },
  deleteCertificationFile: (certId) =>
    apiRequest(`/candidate/certifications/${certId}/file`, { method: 'DELETE' }),
};

export const skillsApi = {
  list: (params = {}) => apiRequest(`/skills${toQueryString(params)}`, { method: 'GET' }),
  submitCustomRequest: (payload) =>
    apiRequest('/skills/requests', { method: 'POST', body: JSON.stringify(payload) }),
  listMyRequests: () => apiRequest('/skills/requests/mine', { method: 'GET' }),
};

export const candidateMatchingApi = {
  getJobMatch: (jobId) => apiRequest(`/candidate/matches/${jobId}`, { method: 'GET' }),
  getRecommendations: (params = {}) =>
    apiRequest(`/candidate/recommendations${toQueryString(params)}`, { method: 'GET' }),
  refreshRecommendations: (params = {}) =>
    apiRequest('/candidate/recommendations/refresh', {
      method: 'POST',
      body: JSON.stringify(params),
    }),
  dismissRecommendation: (jobId) =>
    apiRequest(`/candidate/recommendations/${jobId}/dismiss`, { method: 'POST' }),
  getSkillGaps: (params = {}) =>
    apiRequest(`/candidate/skill-gaps${toQueryString(params)}`, { method: 'GET' }),
  listLearningCatalog: (params = {}) =>
    apiRequest(`/candidate/learning-resources${toQueryString(params)}`, { method: 'GET' }),
  listLearningItems: (status = '') =>
    apiRequest(`/candidate/learning-items${toQueryString({ status })}`, { method: 'GET' }),
  saveLearningItem: (payload) =>
    apiRequest('/candidate/learning-items', { method: 'POST', body: JSON.stringify(payload) }),
  updateLearningItem: (itemId, payload) =>
    apiRequest(`/candidate/learning-items/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  removeLearningItem: (itemId) =>
    apiRequest(`/candidate/learning-items/${itemId}`, { method: 'DELETE' }),
};

export const adminPhase9Api = {
  listSkills: (params = {}) =>
    apiRequest(`/admin/skills${toQueryString(params)}`, { method: 'GET' }),
  createSkill: (payload) =>
    apiRequest('/admin/skills', { method: 'POST', body: JSON.stringify(payload) }),
  updateSkill: (skillId, payload) =>
    apiRequest(`/admin/skills/${skillId}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  listSkillRequests: (params = {}) =>
    apiRequest(`/admin/skill-requests${toQueryString(params)}`, { method: 'GET' }),
  reviewSkillRequest: (requestId, payload) =>
    apiRequest(`/admin/skill-requests/${requestId}/review`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  listLearningResources: (params = {}) =>
    apiRequest(`/admin/learning-resources${toQueryString(params)}`, { method: 'GET' }),
  createLearningResource: (payload) =>
    apiRequest('/admin/learning-resources', { method: 'POST', body: JSON.stringify(payload) }),
  updateLearningResource: (resourceId, payload) =>
    apiRequest(`/admin/learning-resources/${resourceId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
};

export const interviewsApi = {
  listCompanyInterviews: (companyId, params = {}) =>
    apiRequest(`/companies/${companyId}/interviews${toQueryString(params)}`, { method: 'GET' }),
  scheduleInterview: (companyId, applicationId, payload) =>
    apiRequest(`/companies/${companyId}/applications/${applicationId}/interviews`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getCompanyInterview: (companyId, interviewId) =>
    apiRequest(`/companies/${companyId}/interviews/${interviewId}`, { method: 'GET' }),
  updateInterview: (companyId, interviewId, payload) =>
    apiRequest(`/companies/${companyId}/interviews/${interviewId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  cancelInterview: (companyId, interviewId, reason) =>
    apiRequest(`/companies/${companyId}/interviews/${interviewId}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  submitFeedback: (companyId, interviewId, payload) =>
    apiRequest(`/companies/${companyId}/interviews/${interviewId}/feedback`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listCandidateInterviews: (params = {}) =>
    apiRequest(`/candidate/interviews${toQueryString(params)}`, { method: 'GET' }),
  getCandidateInterview: (interviewId) =>
    apiRequest(`/candidate/interviews/${interviewId}`, { method: 'GET' }),
};

export const notificationsApi = {
  list: (params = {}) => apiRequest(`/notifications${toQueryString(params)}`, { method: 'GET' }),
  getUnreadCount: () => apiRequest('/notifications/unread-count', { method: 'GET' }),
  markRead: (notificationId) =>
    apiRequest(`/notifications/${notificationId}/read`, { method: 'PATCH' }),
  markAllRead: () => apiRequest('/notifications/read-all', { method: 'POST' }),
  getPreferences: () => apiRequest('/notifications/preferences', { method: 'GET' }),
  updatePreferences: (payload) =>
    apiRequest('/notifications/preferences', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
};

export const savedSearchesApi = {
  list: () => apiRequest('/candidate/saved-searches', { method: 'GET' }),
  create: (payload) =>
    apiRequest('/candidate/saved-searches', { method: 'POST', body: JSON.stringify(payload) }),
  update: (searchId, payload) =>
    apiRequest(`/candidate/saved-searches/${searchId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  remove: (searchId) => apiRequest(`/candidate/saved-searches/${searchId}`, { method: 'DELETE' }),
};

export const adminGovernanceApi = {
  listUsers: (params = {}) => apiRequest(`/admin/users${toQueryString(params)}`, { method: 'GET' }),
  getUserDetails: (userId) => apiRequest(`/admin/users/${userId}`, { method: 'GET' }),
  updateUserStatus: (userId, payload) =>
    apiRequest(`/admin/users/${userId}/status`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  listAppeals: (params = {}) =>
    apiRequest(`/admin/appeals${toQueryString(params)}`, { method: 'GET' }),
  reviewAppeal: (appealId, payload) =>
    apiRequest(`/admin/appeals/${appealId}/review`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  listLateAppeals: (params = {}) =>
    apiRequest(`/admin/late-appeals${toQueryString(params)}`, { method: 'GET' }),
  reviewLateAppeal: (requestId, payload) =>
    apiRequest(`/admin/late-appeals/${requestId}/review`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  listAuditLogs: (params = {}) =>
    apiRequest(`/admin/audit-logs${toQueryString(params)}`, { method: 'GET' }),
  listSecurityEvents: (params = {}) =>
    apiRequest(`/admin/security-events${toQueryString(params)}`, { method: 'GET' }),
  resolveSecurityEvent: (eventId, payload = {}) =>
    apiRequest(`/admin/security-events/${eventId}/resolve`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
};

export const adminAnalyticsApi = {
  getOverview: (params = {}) =>
    apiRequest(`/admin/analytics/overview${toQueryString(params)}`, { method: 'GET' }),
  getUserStats: (params = {}) =>
    apiRequest(`/admin/analytics/users${toQueryString(params)}`, { method: 'GET' }),
  getCompanyStats: (params = {}) =>
    apiRequest(`/admin/analytics/companies${toQueryString(params)}`, { method: 'GET' }),
  getJobStats: (params = {}) =>
    apiRequest(`/admin/analytics/jobs${toQueryString(params)}`, { method: 'GET' }),
  getApplicationStats: (params = {}) =>
    apiRequest(`/admin/analytics/applications${toQueryString(params)}`, { method: 'GET' }),
  getInterviewStats: (params = {}) =>
    apiRequest(`/admin/analytics/interviews${toQueryString(params)}`, { method: 'GET' }),
  getTrends: (params = {}) =>
    apiRequest(`/admin/analytics/trends${toQueryString(params)}`, { method: 'GET' }),
  getGovernanceActivity: (params = {}) =>
    apiRequest(`/admin/analytics/governance-activity${toQueryString(params)}`, { method: 'GET' }),
};
