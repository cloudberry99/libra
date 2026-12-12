import { InputError, object } from '../shared/validation';
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export async function readJSON(request: Request, maxBytes: number): Promise<Record<string, unknown>> {
  const reader = request.body?.getReader();
  if (!reader) throw new InputError('请求内容为空');
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      const limit = maxBytes >= 1024 * 1024 ? `${maxBytes / (1024 * 1024)} MiB` : `${maxBytes / 1024} KB`;
      throw new HttpError(413, `请求内容超过 ${limit}`);
    }
    chunks.push(value);
  }
  const data = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    data.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return object(JSON.parse(new TextDecoder().decode(data)));
  } catch (error) {
    if (error instanceof InputError) throw error;
    throw new InputError('JSON 格式无效');
  }
}

export function isJSONResponse(response: Response) {
  return /^application\/json(?:\s*;|$)/i.test(response.headers.get('Content-Type') ?? '');
}
