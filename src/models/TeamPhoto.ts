import mongoose, { Model, Schema, Types } from 'mongoose';

/**
 * A photo the promoter takes of their stand on a working day, as proof it is set up (shown to their project manager).
 * Small JPEG (resized on the phone), kept in the database so it works without a file storage; a production setup
 * would move `data` to the file storage the 3D scans use.
 */
export interface TeamPhotoDoc {
  _id: Types.ObjectId;
  assignmentId: Types.ObjectId;
  /** Copied from the assignment: the PM's photos are one indexed query (the module's scope rule). */
  projectManagerId: Types.ObjectId;
  promoterId: Types.ObjectId;
  /** UTC midnight, like the assignment's days. */
  day: Date;
  data: Buffer;
  size: number;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<TeamPhotoDoc>(
  {
    assignmentId: { type: Schema.Types.ObjectId, ref: 'TeamAssignment', required: true },
    projectManagerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    promoterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    day: { type: Date, required: true },
    data: { type: Buffer, required: true },
    size: { type: Number, required: true, min: 1 },
  },
  { timestamps: true },
);

schema.index({ assignmentId: 1, day: 1, createdAt: 1 });
schema.index({ projectManagerId: 1, day: -1 });

// Re-register on every evaluation (same as TeamAssignment): `next dev` would otherwise keep an old schema.
if (mongoose.models.TeamPhoto) mongoose.deleteModel('TeamPhoto');
export const TeamPhoto: Model<TeamPhotoDoc> = mongoose.model<TeamPhotoDoc>('TeamPhoto', schema);
