import { Company } from '../models/Company.js';
import { CompanyMembership } from '../models/CompanyMembership.js';
import {
  COMPANY_SIZES,
  EMAIL_REGEX,
  isValidHttpUrl,
} from '../models/shared/constants.js';
import { AppError } from '../utils/AppError.js';
import { generateSecureToken } from '../utils/cryptoTokens.js';
import { runWithOptionalTransaction } from '../utils/transactions.js';
import { auditService as defaultAuditService } from './auditService.js';
import { cloudinaryService as defaultCloudinaryService } from './cloudinaryService.js';
import {
  sanitizeAssetMetadata,
  validateUploadedFile,
  verifySignedAssetToken,
} from './fileValidationService.js';

const slugifyCompany = (name) => {
  const base = String(name)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return `${base || 'company'}-${generateSecureToken(3)}`;
};

export const sanitizePrivateAsset = (asset) => sanitizeAssetMetadata(asset);

export const sanitizeCompany = (companyDoc, membershipRole = null) => ({
  id: String(companyDoc._id),
  ownerId: String(companyDoc.ownerId),
  name: companyDoc.name,
  slug: companyDoc.slug,
  industry: companyDoc.industry,
  size: companyDoc.size || '',
  location: companyDoc.location,
  website: companyDoc.website || '',
  description: companyDoc.description,
  logo: sanitizePrivateAsset(companyDoc.logo),
  logoPath: companyDoc.logo?.cloudinaryPublicId
    ? `/api/companies/${companyDoc._id}/logo/file`
    : null,
  publicLogoPath:
    companyDoc.verificationStatus === 'verified' && companyDoc.logo?.cloudinaryPublicId
      ? `/api/jobs/companies/${companyDoc._id}/logo`
      : null,
  businessDetails: companyDoc.businessDetails || {},
  verificationStatus: companyDoc.verificationStatus,
  isTrustedForAutoPublish: Boolean(companyDoc.isTrustedForAutoPublish),
  verifiedAt: companyDoc.verifiedAt || null,
  rejectionReason: companyDoc.rejectionReason || '',
  suspensionReason: companyDoc.suspensionReason || '',
  appealDeadlineAt: companyDoc.appealDeadlineAt || null,
  createdAt: companyDoc.createdAt,
  updatedAt: companyDoc.updatedAt,
  ...(membershipRole ? { membershipRole } : {}),
});

export const validatePrivateAssetInput = (
  asset,
  label = 'Asset',
  { expectedCompanyId = null } = {},
) => {
  if (!asset) return undefined;
  if (asset.assetToken) {
    const verified = verifySignedAssetToken(asset.assetToken);
    if (expectedCompanyId && String(verified.companyId) !== String(expectedCompanyId)) {
      throw new AppError(
        `${label} does not belong to this company.`,
        403,
        'FORBIDDEN',
      );
    }
    return {
      assetId: verified.assetId,
      cloudinaryPublicId: verified.cloudinaryPublicId,
      resourceType: verified.resourceType || 'raw',
      deliveryType: verified.deliveryType || 'authenticated',
      fileName: verified.fileName,
      mimeType: verified.mimeType,
      sizeBytes: verified.sizeBytes,
      uploadedAt: verified.uploadedAt ? new Date(verified.uploadedAt) : new Date(),
    };
  }
  const publicId = String(asset.cloudinaryPublicId || '').trim();
  if (!publicId) {
    throw new AppError(`${label} requires a verified uploaded file or asset token.`, 400, 'VALIDATION_ERROR');
  }
  if (publicId.includes('..') || /^https?:\/\//i.test(publicId)) {
    throw new AppError(`${label} must not reference remote URLs or path traversal.`, 400, 'VALIDATION_ERROR');
  }
  const deliveryType = asset.deliveryType || 'authenticated';
  if (!['authenticated', 'private'].includes(deliveryType)) {
    throw new AppError(
      `${label} deliveryType must be 'authenticated' or 'private'.`,
      400,
      'VALIDATION_ERROR',
    );
  }
  return {
    assetId: asset.assetId ? String(asset.assetId).trim() : generateSecureToken(8),
    cloudinaryPublicId: publicId,
    resourceType: asset.resourceType || 'raw',
    deliveryType,
    fileName: asset.fileName ? String(asset.fileName).trim() : undefined,
    mimeType: asset.mimeType ? String(asset.mimeType).trim() : undefined,
    sizeBytes: asset.sizeBytes ? Number(asset.sizeBytes) : undefined,
    uploadedAt: asset.uploadedAt ? new Date(asset.uploadedAt) : new Date(),
  };
};

const validateCompanyPayload = (payload = {}, { isUpdate = false } = {}) => {
  const clean = {};

  if (!isUpdate || payload.name !== undefined) {
    const name = String(payload.name || '').trim();
    if (name.length < 2 || name.length > 120) {
      throw new AppError('Company name must be between 2 and 120 characters.', 400, 'VALIDATION_ERROR');
    }
    clean.name = name;
  }

  if (!isUpdate || payload.industry !== undefined) {
    const industry = String(payload.industry || '').trim();
    if (industry.length < 2 || industry.length > 100) {
      throw new AppError('Industry must be between 2 and 100 characters.', 400, 'VALIDATION_ERROR');
    }
    clean.industry = industry;
  }

  if (!isUpdate || payload.location !== undefined) {
    const location = String(payload.location || '').trim();
    if (location.length < 2 || location.length > 160) {
      throw new AppError('Location must be between 2 and 160 characters.', 400, 'VALIDATION_ERROR');
    }
    clean.location = location;
  }

  if (!isUpdate || payload.description !== undefined) {
    const description = String(payload.description || '').trim();
    if (description.length < 10 || description.length > 4000) {
      throw new AppError(
        'Company description must be between 10 and 4000 characters.',
        400,
        'VALIDATION_ERROR',
      );
    }
    clean.description = description;
  }

  if (payload.size !== undefined) {
    const size = String(payload.size || '').trim();
    if (size && !COMPANY_SIZES.includes(size)) {
      throw new AppError('Invalid company size selection.', 400, 'VALIDATION_ERROR');
    }
    clean.size = size || undefined;
  }

  if (payload.website !== undefined) {
    const website = String(payload.website || '').trim();
    if (website && !isValidHttpUrl(website)) {
      throw new AppError('Company website must be a valid http/https URL.', 400, 'VALIDATION_ERROR');
    }
    clean.website = website || undefined;
  }

  if (payload.logo !== undefined) {
    clean.logo = payload.logo === null ? undefined : validatePrivateAssetInput(payload.logo, 'Company logo');
  }

  if (payload.businessDetails !== undefined && payload.businessDetails !== null) {
    const bd = payload.businessDetails;
    const nextBd = {};
    if (bd.registrationNumber !== undefined) {
      nextBd.registrationNumber = String(bd.registrationNumber || '').trim().slice(0, 80) || undefined;
    }
    if (bd.foundedYear !== undefined && bd.foundedYear !== '') {
      const yr = Number.parseInt(bd.foundedYear, 10);
      if (!Number.isFinite(yr) || yr < 1800 || yr > 2100) {
        throw new AppError('Founded year must be between 1800 and 2100.', 400, 'VALIDATION_ERROR');
      }
      nextBd.foundedYear = yr;
    }
    if (bd.contactEmail !== undefined) {
      const contactEmail = String(bd.contactEmail || '').trim().toLowerCase();
      if (contactEmail && !EMAIL_REGEX.test(contactEmail)) {
        throw new AppError('Invalid business contact email.', 400, 'VALIDATION_ERROR');
      }
      nextBd.contactEmail = contactEmail || undefined;
    }
    if (bd.contactPhone !== undefined) {
      nextBd.contactPhone = String(bd.contactPhone || '').trim().slice(0, 40) || undefined;
    }
    clean.businessDetails = nextBd;
  }

  return clean;
};

export const createCompanyService = ({
  CompanyModel = Company,
  MembershipModel = CompanyMembership,
  cloudinaryService = defaultCloudinaryService,
  auditService = defaultAuditService,
  withTransaction = runWithOptionalTransaction,
} = {}) => {
  const listMyCompanies = async (userId) => {
    const memberships = await MembershipModel.find({ userId, status: 'active' }).lean();
    if (!memberships.length) return [];

    const companyIds = memberships.map((m) => m.companyId);
    const companies = await CompanyModel.find({ _id: { $in: companyIds } }).lean();
    const roleMap = new Map(memberships.map((m) => [String(m.companyId), m.role]));

    return companies.map((company) => sanitizeCompany(company, roleMap.get(String(company._id))));
  };

  const getCompanyById = async ({ companyId, membershipRole }) => {
    const company = await CompanyModel.findById(companyId);
    if (!company) {
      throw new AppError('Company not found.', 404, 'COMPANY_NOT_FOUND');
    }
    return sanitizeCompany(company, membershipRole);
  };

  const createCompany = async ({ userId, payload, ipAddress }) => {
    const clean = validateCompanyPayload(payload, { isUpdate: false });

    const created = await withTransaction(async (dbSession) => {
      const opts = dbSession ? { session: dbSession } : {};
      const [company] = await CompanyModel.create(
        [
          {
            ...clean,
            ownerId: userId,
            slug: slugifyCompany(clean.name),
            verificationStatus: 'pending',
            isTrustedForAutoPublish: false,
          },
        ],
        opts,
      );

      await MembershipModel.create(
        [
          {
            companyId: company._id,
            userId,
            role: 'owner',
            status: 'active',
          },
        ],
        opts,
      );

      await auditService.recordAudit(
        {
          actorId: userId,
          actorRole: 'recruiter',
          action: 'COMPANY_CREATED',
          resourceType: 'Company',
          resourceId: company._id,
          companyId: company._id,
          metadata: { name: company.name },
          ipAddress,
        },
        dbSession,
      );

      return company;
    });

    return sanitizeCompany(created, 'owner');
  };

  const updateCompany = async ({
    companyId,
    actorUserId,
    actorMembershipRole,
    payload,
    ipAddress,
  }) => {
    if (!['owner', 'company_admin'].includes(actorMembershipRole)) {
      throw new AppError(
        'Only Owner or Company Admin can update company profile.',
        403,
        'COMPANY_FORBIDDEN',
      );
    }

    const clean = validateCompanyPayload(payload, { isUpdate: true });
    if (Object.keys(clean).length === 0) {
      throw new AppError('No valid company profile fields supplied.', 400, 'VALIDATION_ERROR');
    }

    const company = await CompanyModel.findById(companyId);
    if (!company) {
      throw new AppError('Company not found.', 404, 'COMPANY_NOT_FOUND');
    }

    Object.assign(company, clean);
    await company.save();

    await auditService.recordAudit({
      actorId: actorUserId,
      actorRole: 'recruiter',
      action: 'COMPANY_UPDATED',
      resourceType: 'Company',
      resourceId: company._id,
      companyId: company._id,
      metadata: { updatedFields: Object.keys(clean) },
      ipAddress,
    });

    return sanitizeCompany(company, actorMembershipRole);
  };

  const uploadCompanyLogo = async ({
    companyId,
    actorUserId,
    actorMembershipRole,
    file,
    ipAddress,
  }) => {
    if (!['owner', 'company_admin'].includes(actorMembershipRole)) {
      throw new AppError(
        'Only Owner or Company Admin can upload the company logo.',
        403,
        'COMPANY_FORBIDDEN',
      );
    }

    const validated = validateUploadedFile(file, 'COMPANY_LOGO');
    const company = await CompanyModel.findById(companyId);
    if (!company) {
      throw new AppError('Company not found.', 404, 'COMPANY_NOT_FOUND');
    }
    const previousLogo = company.logo;

    const uploaded = await cloudinaryService.uploadBuffer({
      buffer: validated.buffer,
      category: 'company_logos',
      ownerId: String(company._id),
      resourceType: 'image',
      deliveryType: 'authenticated',
    });

    try {
      company.logo = {
        assetId: uploaded.assetId,
        cloudinaryPublicId: uploaded.cloudinaryPublicId,
        resourceType: 'image',
        deliveryType: 'authenticated',
        fileName: validated.fileName,
        mimeType: validated.mimeType,
        sizeBytes: validated.sizeBytes,
        uploadedAt: new Date(),
      };
      await company.save();

      if (previousLogo?.cloudinaryPublicId) {
        await cloudinaryService.deleteAsset({
          cloudinaryPublicId: previousLogo.cloudinaryPublicId,
          resourceType: 'image',
          deliveryType: previousLogo.deliveryType || 'authenticated',
        });
      }

      await auditService.recordAudit({
        actorId: actorUserId,
        actorRole: 'recruiter',
        action: 'COMPANY_LOGO_UPDATED',
        resourceType: 'Company',
        resourceId: company._id,
        companyId: company._id,
        metadata: { fileName: validated.fileName, sizeBytes: validated.sizeBytes },
        ipAddress,
      });

      return sanitizeCompany(company, actorMembershipRole);
    } catch (error) {
      await cloudinaryService.deleteAsset({
        cloudinaryPublicId: uploaded.cloudinaryPublicId,
        resourceType: 'image',
        deliveryType: 'authenticated',
      });
      throw error;
    }
  };

  const deleteCompanyLogo = async ({
    companyId,
    actorUserId,
    actorMembershipRole,
    ipAddress,
  }) => {
    if (!['owner', 'company_admin'].includes(actorMembershipRole)) {
      throw new AppError(
        'Only Owner or Company Admin can remove the company logo.',
        403,
        'COMPANY_FORBIDDEN',
      );
    }

    const company = await CompanyModel.findById(companyId);
    if (!company) {
      throw new AppError('Company not found.', 404, 'COMPANY_NOT_FOUND');
    }
    const previousLogo = company.logo;
    if (!previousLogo?.cloudinaryPublicId) {
      return sanitizeCompany(company, actorMembershipRole);
    }

    company.logo = undefined;
    await company.save();

    await cloudinaryService.deleteAsset({
      cloudinaryPublicId: previousLogo.cloudinaryPublicId,
      resourceType: 'image',
      deliveryType: previousLogo.deliveryType || 'authenticated',
    });

    await auditService.recordAudit({
      actorId: actorUserId,
      actorRole: 'recruiter',
      action: 'COMPANY_LOGO_REMOVED',
      resourceType: 'Company',
      resourceId: company._id,
      companyId: company._id,
      ipAddress,
    });

    return sanitizeCompany(company, actorMembershipRole);
  };

  const getCompanyLogoFile = async ({ companyId, mode = 'member', actorUserId, ipAddress }) => {
    const company = await CompanyModel.findById(companyId);
    if (!company || !company.logo?.cloudinaryPublicId) {
      throw new AppError('Company logo not found.', 404, 'ASSET_NOT_FOUND');
    }

    if (mode === 'public' && company.verificationStatus !== 'verified') {
      throw new AppError(
        'Company logo is not publicly visible until the company is verified.',
        403,
        'COMPANY_NOT_VERIFIED',
      );
    }

    const logo = company.logo;
    const { buffer, contentType } = await cloudinaryService.fetchAssetBuffer({
      cloudinaryPublicId: logo.cloudinaryPublicId,
      resourceType: logo.resourceType || 'image',
      deliveryType: logo.deliveryType || 'authenticated',
      mimeType: logo.mimeType,
      fileName: logo.fileName,
    });

    if (mode === 'admin' && actorUserId) {
      await auditService.recordAudit({
        actorId: actorUserId,
        actorRole: 'admin',
        action: 'ADMIN_COMPANY_LOGO_ACCESSED',
        resourceType: 'Company',
        resourceId: company._id,
        companyId: company._id,
        ipAddress,
      });
    }

    return {
      buffer,
      contentType: logo.mimeType || contentType || 'image/png',
      fileName: logo.fileName || 'company-logo.png',
    };
  };

  return {
    listMyCompanies,
    getCompanyById,
    createCompany,
    updateCompany,
    uploadCompanyLogo,
    deleteCompanyLogo,
    getCompanyLogoFile,
  };
};

export const companyService = createCompanyService();
