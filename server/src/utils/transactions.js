import mongoose from 'mongoose';

export const runWithOptionalTransaction = async (work) => {
  if (mongoose.connection.readyState !== 1) {
    return work(null);
  }
  const dbSession = await mongoose.startSession();
  try {
    let result;
    await dbSession.withTransaction(async () => {
      result = await work(dbSession);
    });
    return result;
  } catch (error) {
    const isStandaloneTopology =
      error?.code === 20 ||
      /Transaction numbers are only allowed on a replica set/i.test(error?.message || '');
    if (isStandaloneTopology) {
      return work(null);
    }
    throw error;
  } finally {
    await dbSession.endSession();
  }
};
