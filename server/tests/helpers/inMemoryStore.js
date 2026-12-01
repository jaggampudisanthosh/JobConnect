import mongoose from 'mongoose';

const matchesQuery = (doc, query = {}) =>
  Object.entries(query).every(([key, condition]) => {
    const val = doc[key];
    if (condition && typeof condition === 'object' && !(condition instanceof mongoose.Types.ObjectId) && !(condition instanceof Date)) {
      if ('$gt' in condition) return val instanceof Date && val > condition.$gt;
      if ('$lte' in condition) return val != null && new Date(val) <= condition.$lte;
      if ('$exists' in condition) return condition.$exists ? val !== undefined : val === undefined;
      if ('$in' in condition) {
        return condition.$in.some((item) => String(item) === String(val));
      }
    }
    if (val instanceof mongoose.Types.ObjectId || condition instanceof mongoose.Types.ObjectId) {
      return String(val) === String(condition);
    }
    return val === condition;
  });

class QueryChain {
  constructor(executor) {
    this.executor = executor;
  }
  select() {
    return this;
  }
  lean() {
    return this;
  }
  then(resolve, reject) {
    return Promise.resolve(this.executor()).then(resolve, reject);
  }
}

export class InMemoryModel {
  constructor() {
    this.docs = [];
  }

  _wrap(raw) {
    if (!raw) return null;
    const store = this.docs;
    const doc = {
      ...raw,
      async save() {
        const idx = store.findIndex((item) => String(item._id) === String(doc._id));
        const copy = { ...doc };
        delete copy.save;
        if (idx >= 0) store[idx] = copy;
        else store.push(copy);
        return doc;
      },
    };
    return doc;
  }

  async create(input) {
    const isArray = Array.isArray(input);
    const items = isArray ? input : [input];
    const created = items.map((item) => {
      const record = {
        _id: item._id || new mongoose.Types.ObjectId(),
        accountStatus: item.accountStatus,
        isEmailVerified: item.isEmailVerified,
        ...item,
      };
      this.docs.push(record);
      return this._wrap(record);
    });
    return isArray ? created : created[0];
  }

  findOne(query = {}) {
    return new QueryChain(() => {
      const found = this.docs.find((doc) => matchesQuery(doc, query));
      return this._wrap(found);
    });
  }

  findById(id) {
    return new QueryChain(() => {
      const found = this.docs.find((doc) => String(doc._id) === String(id));
      return this._wrap(found);
    });
  }

  find(query = {}) {
    return new QueryChain(() =>
      this.docs.filter((doc) => matchesQuery(doc, query)).map((d) => this._wrap(d)),
    );
  }

  async updateOne(query, update) {
    const found = this.docs.find((doc) => matchesQuery(doc, query));
    if (!found) return { modifiedCount: 0 };
    if (update.$set) Object.assign(found, update.$set);
    return { modifiedCount: 1 };
  }

  async updateMany(query, update) {
    let modifiedCount = 0;
    for (const doc of this.docs) {
      if (matchesQuery(doc, query)) {
        if (update.$set) Object.assign(doc, update.$set);
        modifiedCount += 1;
      }
    }
    return { modifiedCount };
  }
}

export const parseCookies = (setCookieHeaders = []) => {
  const jar = {};
  for (const header of setCookieHeaders) {
    const [pair] = header.split(';');
    const eqIndex = pair.indexOf('=');
    if (eqIndex > 0) {
      const name = pair.slice(0, eqIndex).trim();
      const value = decodeURIComponent(pair.slice(eqIndex + 1).trim());
      jar[name] = value;
    }
  }
  return jar;
};

export const formatCookieHeader = (jar) =>
  Object.entries(jar)
    .filter(([, v]) => Boolean(v))
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('; ');
