import { get, put, del, head } from "@vercel/blob";

const options = { access: "private", addRandomSuffix: false };
async function load(path) {
  const response = await get(path, { access: "private", useCache: false });
  if (!response) return null;
  return {
    data: await new Response(response.stream).json(),
    etag: response.blob.etag,
  };
}
async function save(path, data, etag, ttlDays) {
  await put(path, JSON.stringify(data), {
    ...options,
    contentType: "application/octet-stream",
    ...(etag ? { ifMatch: etag, allowOverwrite: true } : {}),
    ...(ttlDays ? { ttlDays } : {}),
  });
}
export const findAccount = async (key) => (await load("accounts/" + key))?.data;
export async function create(id, key, hash, state) {
  await save("users/" + id, state, null, key ? undefined : 2);
  if (key) await save("accounts/" + key, { id, hash });
}
export const issue = (key, uid, expires) =>
  save("sessions/" + key, { uid, expires }, null, 2);
export const revoke = (key) => del("sessions/" + key);
export async function session(key) {
  const row = (await load("sessions/" + key))?.data;
  return row?.expires > Date.now() ? row.uid : undefined;
}
export async function read(id) {
  return (await load("users/" + id)).data;
}
// A stale cart or duplicate confirmation must fail before success is returned.
export async function transaction(id, fn) {
  const path = "users/" + id;
  const { data, etag } = await load(path);
  const before = JSON.stringify(data);
  const result = fn(data);
  if (JSON.stringify(data) !== before) {
    try {
      await save(path, data, etag, id.startsWith("guest-") ? 2 : undefined);
    } catch (error) {
      console.warn("State write failed", error.name);
      const metadata = await head(path);
      const latest = await load(path);
      if (latest?.etag !== etag || JSON.stringify(latest.data) !== before)
        throw new Error("Cart changed. Refresh your cart and review again.");
      await save(path, data, metadata.etag, id.startsWith("guest-") ? 2 : undefined);
    }
  }
  return result;
}
export async function reserve(day, uid, perUser, total) {
  const path = "usage/" + day;
  const previous = await load(path);
  const usage = previous?.data ?? { calls: 0, users: {} };
  const count = usage.users[uid] ?? 0;
  if (count >= perUser || usage.calls >= total)
    throw new Error("Daily AI request limit reached");
  usage.calls++;
  usage.users[uid] = count + 1;
  await save(path, usage, previous?.etag, 2);
}
