import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL || '';
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY || '';
if (!url || !key) console.error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY.');
export const supabase = createClient(url || 'https://invalid.supabase.co', key || 'missing-key');
export const db = {} as const;

export enum OperationType { CREATE='create', UPDATE='update', DELETE='delete', LIST='list', GET='get', WRITE='write' }
export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  console.error('Kavora data error', { error, operationType, path });
  throw error instanceof Error ? error : new Error(String(error));
}
const SERVER_TIMESTAMP = '__KAVORA_SERVER_TIMESTAMP__';
const INCREMENT = '__KAVORA_INCREMENT__';
type Ref = { collection: string; id?: string };
type Filter = { field: string; value: unknown };
type QuerySpec = { collection: string; filters: Filter[]; max?: number };
const timestamp = () => new Date().toISOString();
export const serverTimestamp = () => SERVER_TIMESTAMP;
export const increment = (amount: number) => ({ [INCREMENT]: amount });
export function collection(_db: unknown, name: string): Ref { return { collection: name }; }
export function doc(_db: unknown, name: string, id: string): Ref { return { collection: name, id }; }
export function where(field: string, _op: '==', value: unknown): Filter { return { field, value }; }
export function limit(max: number) { return { max }; }
export function query(ref: Ref, ...parts: (Filter | { max: number })[]): QuerySpec {
  return { collection: ref.collection, filters: parts.filter((x): x is Filter => 'field' in x), max: parts.find((x): x is {max:number} => 'max' in x)?.max };
}
function resolve(value: any): any {
  if (value === SERVER_TIMESTAMP) return timestamp();
  if (Array.isArray(value)) return value.map(resolve);
  if (value && typeof value === 'object') {
    if (INCREMENT in value) return value;
    return Object.fromEntries(Object.entries(value).map(([k,v]) => [k, resolve(v)]));
  }
  return value;
}
function isPublic(collectionName: string, data: Record<string, any>) {
  return (collectionName === 'products' && data.status === 'published') ||
    (collectionName === 'stores' && data.isPublished === true);
}
function snapshot(collectionName: string, documentId: string, data: any) {
  return { id: documentId, exists: () => data !== null, data: () => data, ref: { collection: collectionName, id: documentId } };
}
async function currentUid(): Promise<string> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error('Please sign in first.');
  return data.user.id;
}
export async function getDoc(ref: Ref) {
  const { data, error } = await supabase.from('kavora_documents').select('data').eq('collection_name', ref.collection).eq('document_id', ref.id!).maybeSingle();
  if (error) throw error;
  return snapshot(ref.collection, ref.id!, data?.data ?? null);
}
export async function getDocs(spec: Ref | QuerySpec) {
  const q = 'filters' in spec ? spec : { collection: spec.collection, filters: [] as Filter[] };
  let request = supabase.from('kavora_documents').select('document_id,data').eq('collection_name', q.collection);
  for (const f of q.filters) request = request.eq(`data->>${f.field}`, String(f.value));
  if (q.max) request = request.limit(q.max);
  const { data, error } = await request;
  if (error) throw error;
  const docs = (data || []).map(row => snapshot(q.collection, row.document_id, row.data));
  return { docs, empty: docs.length === 0, size: docs.length, forEach: (fn: (item: any) => void) => docs.forEach(fn) };
}
export async function setDoc(ref: Ref, payload: Record<string, any>, options?: { merge?: boolean }) {
  const uid = await currentUid();
  const prior = options?.merge ? await getDoc(ref) : null;
  const oldData = prior?.exists() ? prior.data() : {};
  const next = { ...oldData, ...resolve(payload) };
  const { error } = await supabase.from('kavora_documents').upsert({
    collection_name: ref.collection, document_id: ref.id!, owner_id: uid, data: next,
    is_public: isPublic(ref.collection, next), updated_at: timestamp()
  }, { onConflict: 'collection_name,document_id' });
  if (error) throw error;
}
export async function updateDoc(ref: Ref, payload: Record<string, any>) {
  const existing = await getDoc(ref);
  if (!existing.exists()) throw new Error('Record not found.');
  const uid = await currentUid();
  const oldData = existing.data();
  const next = { ...oldData };
  for (const [key,value] of Object.entries(payload)) {
    const v = resolve(value);
    next[key] = v && typeof v === 'object' && INCREMENT in v ? Number(oldData[key] || 0) + Number(v[INCREMENT]) : v;
  }
  const { error } = await supabase.from('kavora_documents').update({ data: next, is_public: isPublic(ref.collection,next), updated_at: timestamp() }).eq('collection_name',ref.collection).eq('document_id',ref.id!);
  if (error) throw error;
}
export async function deleteDoc(ref: Ref) {
  const { error } = await supabase.from('kavora_documents').delete().eq('collection_name',ref.collection).eq('document_id',ref.id!);
  if (error) throw error;
}
export function writeBatch(_db: unknown) {
  const tasks: (() => Promise<unknown>)[] = [];
  return {
    update: (ref: Ref, data: Record<string,any>) => tasks.push(() => updateDoc(ref,data)),
    set: (ref: Ref, data: Record<string,any>) => tasks.push(() => setDoc(ref,data)),
    delete: (ref: Ref) => tasks.push(() => deleteDoc(ref)),
    commit: async () => { for (const task of tasks) await task(); }
  };
}
export async function testConnection(): Promise<void> {
  const { error } = await supabase.from('kavora_documents').select('document_id').limit(1);
  if (error) console.warn('Supabase connection check:', error.message);
}

export function onAuthStateChanged(callback: (user: any) => void) {
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    Promise.resolve().then(() => callback(session?.user ?? null));
  });
  void supabase.auth.getSession().then(({ data: sessionData }) => {
    callback(sessionData.session?.user ?? null);
  });
  return { data: { subscription: data.subscription } };
}
export async function signInWithOAuth(args: { provider: 'google'; options?: { redirectTo?: string } }) {
  const { data, error } = await supabase.auth.signInWithOAuth(args);
  if (error) throw error;
  return data;
}
export async function signOut() {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}
