import mongoose from 'mongoose';

const { Schema } = mongoose;

const privateNoteSchema = new Schema({
  authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  content: { type: String, required: true, trim: true, maxlength: 2000 },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

const recruiterCandidateBookmarkSchema = new Schema(
  {
    companyId: {
      type: Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
    },
    recruiterId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    candidateId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    jobId: {
      type: Schema.Types.ObjectId,
      ref: 'Job',
    },
    folder: {
      type: String,
      trim: true,
      default: 'Shortlist',
      maxlength: 80,
    },
    tags: [{ type: String, trim: true, maxlength: 40 }],
    privateNotes: [privateNoteSchema],
  },
  {
    collection: 'recruiter_candidate_bookmarks',
    timestamps: true,
  },
);

recruiterCandidateBookmarkSchema.index(
  { companyId: 1, recruiterId: 1, candidateId: 1 },
  { unique: true },
);
recruiterCandidateBookmarkSchema.index({ recruiterId: 1, folder: 1 });

export const RecruiterCandidateBookmark = mongoose.model(
  'RecruiterCandidateBookmark',
  recruiterCandidateBookmarkSchema,
);
