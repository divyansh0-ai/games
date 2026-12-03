import type { Mirrors } from '../shared/coast.ts';
import type {
  ErrorResponse,
  JoinResponse,
  PublishRequest,
  PublishResponse,
  PuzzleResponse,
  ShareResponse,
  SolveRequest,
  SolveResponse,
} from '../shared/api.ts';

// The server and client share these types, so checking the `type` tag is
// enough to tell the responses apart.
const isError = (value: unknown): value is ErrorResponse =>
  !!value && typeof value === 'object' && 'status' in value && value.status === 'error';

const isPuzzle = (value: unknown): value is PuzzleResponse =>
  !!value && typeof value === 'object' && 'type' in value && value.type === 'puzzle';

const isSolve = (value: unknown): value is SolveResponse =>
  !!value && typeof value === 'object' && 'type' in value && value.type === 'solve';

const read = async (res: Response): Promise<unknown> => {
  const data: unknown = await res.json();
  if (isError(data)) throw new Error(data.message);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return data;
};

export const fetchPuzzle = async (): Promise<PuzzleResponse> => {
  const data = await read(await fetch('/api/puzzle'));
  if (!isPuzzle(data)) throw new Error('Unexpected response');
  return data;
};

const isPublish = (value: unknown): value is PublishResponse =>
  !!value && typeof value === 'object' && 'type' in value && value.type === 'publish';

export const publishCoast = async (request: PublishRequest): Promise<PublishResponse> => {
  const res = await fetch('/api/coasts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  });
  const data = await read(res);
  if (!isPublish(data)) throw new Error('Unexpected response');
  return data;
};

export const submitSolution = async (mirrors: Mirrors): Promise<SolveResponse> => {
  const body: SolveRequest = { mirrors: [...mirrors.entries()] };
  const res = await fetch('/api/solve', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await read(res);
  if (!isSolve(data)) throw new Error('Unexpected response');
  return data;
};

const isShare = (value: unknown): value is ShareResponse =>
  !!value && typeof value === 'object' && 'type' in value && value.type === 'share';

const isJoin = (value: unknown): value is JoinResponse =>
  !!value && typeof value === 'object' && 'type' in value && value.type === 'join';

export const shareResult = async (): Promise<ShareResponse> => {
  const data = await read(await fetch('/api/share', { method: 'POST' }));
  if (!isShare(data)) throw new Error('Unexpected response');
  return data;
};

export const joinSubreddit = async (): Promise<JoinResponse> => {
  const data = await read(await fetch('/api/join', { method: 'POST' }));
  if (!isJoin(data)) throw new Error('Unexpected response');
  return data;
};
