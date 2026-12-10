import { MongoMemoryReplSet } from 'mongodb-memory-server';

const setup = async (project) => {
  const mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } });

  project.provide('MONGODB_TEST_URI', mongoServer.getUri());

  return async () => {
    await mongoServer.stop();
  };
};

export default setup;
