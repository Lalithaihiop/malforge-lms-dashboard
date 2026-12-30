const mongoose = require('mongoose');

// Share the application's authenticated pool across all express-rate-limit stores.
class MongoRateStore {
  constructor({ collectionName, expireTimeMs }) {
    this.collectionName = collectionName;
    this.windowMs = expireTimeMs;
  }

  async collection() {
    const db = mongoose.connection.db;
    if (this.db !== db) {
      this.db = db;
      this.ready = undefined;
    }
    const collection = db.collection(this.collectionName);
    this.ready ??= collection.createIndex({ expirationDate: 1 }, { expireAfterSeconds: 0 })
      .catch(error => {
        this.ready = undefined;
        throw error;
      });
    await this.ready;
    return collection;
  }

  async increment(key) {
    const collection = await this.collection();
    // TTL cleanup is asynchronous. Reset expired counters atomically on access.
    const active = { $gt: ['$expirationDate', '$$NOW'] };
    const record = await collection.findOneAndUpdate(
      { _id: key },
      [{ $set: {
        counter: { $cond: [active, { $add: ['$counter', 1] }, 1] },
        expirationDate: { $cond: [active, '$expirationDate', { $add: ['$$NOW', this.windowMs] }] },
      } }],
      { upsert: true, returnDocument: 'after', includeResultMetadata: false }
    );
    return { totalHits: record.counter, resetTime: record.expirationDate };
  }

  async decrement(key) {
    const collection = await this.collection();
    await collection.updateOne({ _id: key, counter: { $gt: 0 } }, { $inc: { counter: -1 } });
  }

  async resetKey(key) {
    const collection = await this.collection();
    await collection.deleteOne({ _id: key });
  }
}

module.exports = MongoRateStore;
