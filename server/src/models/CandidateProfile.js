import mongoose from 'mongoose';
import {
  CANDIDATE_WORK_MODES,
  EDUCATION_LEVELS,
  isValidHttpUrl,
  JOB_TYPES,
  MAX_PROJECT_IMAGES,
  SKILL_PROFICIENCIES,
} from './shared/constants.js';
import { privateCloudinaryAssetSchema } from './shared/subSchemas.js';

const { Schema } = mongoose;

const candidateSkillSchema = new Schema(
  {
    skillId: {
      type: Schema.Types.ObjectId,
      ref: 'Skill',
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    normalizedName: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 80,
    },
    proficiency: {
      type: String,
      enum: SKILL_PROFICIENCIES,
      default: 'intermediate',
    },
    yearsOfExperience: {
      type: Number,
      min: 0,
      max: 60,
      default: 0,
    },
  },
  { _id: false },
);

const educationSchema = new Schema({
  institution: { type: String, required: true, trim: true, maxlength: 160 },
  degree: { type: String, required: true, trim: true, maxlength: 120 },
  fieldOfStudy: { type: String, trim: true, maxlength: 120 },
  level: {
    type: String,
    required: true,
    enum: EDUCATION_LEVELS.filter((lvl) => lvl !== 'unspecified'),
  },
  startDate: { type: Date, required: true },
  endDate: { type: Date },
  isCurrent: { type: Boolean, default: false },
  grade: { type: String, trim: true, maxlength: 40 },
});

const experienceSchema = new Schema({
  companyName: { type: String, required: true, trim: true, maxlength: 160 },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  location: { type: String, trim: true, maxlength: 120 },
  workMode: { type: String, enum: CANDIDATE_WORK_MODES },
  startDate: { type: Date, required: true },
  endDate: { type: Date },
  isCurrent: { type: Boolean, default: false },
  description: { type: String, trim: true, maxlength: 2000 },
});

const projectSchema = new Schema({
  title: { type: String, required: true, trim: true, maxlength: 140 },
  description: { type: String, required: true, trim: true, maxlength: 2000 },
  technologies: [{ type: String, trim: true, maxlength: 60 }],
  projectUrl: {
    type: String,
    trim: true,
    validate: { validator: isValidHttpUrl, message: 'Invalid project URL' },
  },
  repositoryUrl: {
    type: String,
    trim: true,
    validate: { validator: isValidHttpUrl, message: 'Invalid repository URL' },
  },
  startDate: { type: Date },
  endDate: { type: Date },
  images: {
    type: [privateCloudinaryAssetSchema],
    default: [],
    validate: {
      validator: (arr) => !Array.isArray(arr) || arr.length <= MAX_PROJECT_IMAGES,
      message: `A project may have at most ${MAX_PROJECT_IMAGES} images.`,
    },
  },
});

const certificationSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 160 },
  issuingOrganization: { type: String, required: true, trim: true, maxlength: 160 },
  credentialId: { type: String, trim: true, maxlength: 120 },
  credentialUrl: {
    type: String,
    trim: true,
    validate: { validator: isValidHttpUrl, message: 'Invalid credential URL' },
  },
  issuedAt: { type: Date },
  expiresAt: { type: Date },
  certificateFile: {
    type: privateCloudinaryAssetSchema,
  },
});

const candidateProfileSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    headline: {
      type: String,
      trim: true,
      maxlength: 160,
    },
    summary: {
      type: String,
      trim: true,
      maxlength: 2000,
    },
    totalExperienceYears: {
      type: Number,
      min: 0,
      max: 60,
      default: 0,
    },
    highestEducationLevel: {
      type: String,
      enum: EDUCATION_LEVELS.filter((lvl) => lvl !== 'unspecified'),
      default: 'none',
    },
    currentLocation: {
      type: String,
      trim: true,
      maxlength: 120,
    },
    preferredLocations: [{ type: String, trim: true, maxlength: 120 }],
    preferredWorkModes: [{ type: String, enum: CANDIDATE_WORK_MODES }],
    preferredJobTypes: [{ type: String, enum: JOB_TYPES }],
    expectedSalary: {
      min: { type: Number, min: 0 },
      max: { type: Number, min: 0 },
      currency: { type: String, trim: true, uppercase: true, default: 'INR', maxlength: 10 },
    },
    skills: [candidateSkillSchema],
    education: [educationSchema],
    experience: [experienceSchema],
    projects: [projectSchema],
    certifications: [certificationSchema],
    activeResumeId: {
      type: Schema.Types.ObjectId,
      ref: 'Resume',
    },
    profileCompleteness: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
  },
  {
    collection: 'candidate_profiles',
    timestamps: true,
  },
);

candidateProfileSchema.index({ userId: 1 }, { unique: true });
candidateProfileSchema.index({ 'skills.normalizedName': 1 });
candidateProfileSchema.index({ totalExperienceYears: 1, highestEducationLevel: 1 });

export const CandidateProfile = mongoose.model('CandidateProfile', candidateProfileSchema);
