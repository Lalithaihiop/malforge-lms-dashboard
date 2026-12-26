const { MongoClient } = require('mongodb');

async function run() {
  const client = new MongoClient('mongodb://127.0.0.1:27017');
  await client.connect();
  const db = client.db('malforge');

  const repos = await db.collection('repositories').find().toArray();
  console.log('--- REPOSITORIES ---');
  console.log(repos);

  const cards = await db.collection('cards').aggregate([
    { $lookup: { from: 'repositories', localField: '_id', foreignField: 'card', as: 'repo' } },
    { $project: { _id: 1, title: 1, internalRepoSlug: { $arrayElemAt: ['$repo.slug', 0] } } }
  ]).toArray();

  console.log('--- MATCHING CARDS ---');
  console.log(cards.filter(x => x.internalRepoSlug));

  await client.close();
}

run().catch(console.dir);
