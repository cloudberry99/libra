import { useState, type FormEvent } from 'react';
import { Check, ScanText } from 'lucide-react';
import { parseLineText, type LineGroup } from '../../shared/text-lines';
import { MAX_SERVER_IMPORT_BYTES, validateServerImport } from '../../shared/server-import';
import type { Endpoint, ServerImportResult } from '../../shared/types';
import { Modal } from '../components/Modal';
import { Button, Field, Message } from '../components/ui';
import { api, errorMessage } from '../api';
import { useEditorClose } from '../useEditorClose';

type Props = { close: () => void } & (
  | { apply: (lines: Endpoint[]) => void; hasPrimary: boolean }
  | { save: (result: ServerImportResult) => void; catalogRevision: string }
);

export function TextImport(props: Props) {
  const single = 'apply' in props;
  const [text, setText] = useState('');
  const [preview, setPreview] = useState<ReturnType<typeof parseLineText> | null>(null);
  const [excluded, setExcluded] = useState<Set<Endpoint>>(new Set());
  const [active, setActive] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { requestClose, confirmation } = useEditorClose(text, props.close, busy);
  const selected = (group: LineGroup) => group.lines.filter((line) => !excluded.has(line));
  const groups = preview?.groups ?? [];
  const included = groups.filter((group, i) => (!single || i === active) && selected(group).length);
  const total = included.reduce((n, group) => n + selected(group).length, 0);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError('');
    try {
      if (!preview) {
        const result = parseLineText(text);
        if (!result.groups.length) throw new Error('没有识别到播放线路，请粘贴含 HTTP 或 HTTPS 地址的消息。');
        setActive(0);
        setExcluded(new Set());
        setPreview(result);
        return;
      }
      if (!total) return;
      if (single) props.apply(selected(included[0]));
      else {
        const configs = validateServerImport(
          included.map((group) => {
            const [primary, ...alternates] = selected(group);
            return { type: 'emby', name: group.name, primary, alternates };
          }),
        );
        setBusy(true);
        props.save(
          await api<ServerImportResult>('/api/servers/import', 'POST', {
            configs,
            catalogRevision: props.catalogRevision,
          }),
        );
      }
      props.close();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Modal
        title={single ? '批量添加线路' : '批量导入服务器'}
        subtitle={
          single
            ? '只填入当前草稿。已填写的主线路和备用线路会保留。'
            : '每组新建一台服务器。主地址和用户名都相同的配置会跳过。'
        }
        close={requestClose}
      >
        <form onSubmit={submit}>
          <div className="modal-body">
            {!preview ? (
              <>
                <Field label="线路消息" hint="支持名称和地址分行或同行。多台服务器可用单独一行 --- 分隔。">
                  <textarea
                    rows={10}
                    autoFocus
                    spellCheck={false}
                    autoComplete="off"
                    placeholder={
                      '主线路\nhttps://media.example.com\n备用线路：https://backup.example.com:8443'
                    }
                    value={text}
                    maxLength={MAX_SERVER_IMPORT_BYTES}
                    onChange={(e) => {
                      setText(e.target.value);
                      setError('');
                    }}
                  />
                </Field>
                <Message>原文仅在浏览器中识别。请核对所选线路，账号和密码需手动填写。</Message>
              </>
            ) : (
              <>
                <div className="line-selection-heading">
                  <strong>已选 {total} 条线路</strong>
                  <button
                    type="button"
                    className="text-button"
                    disabled={busy}
                    onClick={() => {
                      setPreview(null);
                      setError('');
                    }}
                  >
                    修改原文
                  </button>
                </div>
                <p className="field-note">
                  {single && props.hasPrimary ? '去重后追加为备用线路。' : '每组首条勾选的地址将作为主线路。'}
                  {preview.duplicates > 0 && `已去重 ${preview.duplicates} 条。`}
                  {preview.skipped > 0 && `已忽略 ${preview.skipped} 个无效或无关地址。`}
                </p>
                {single && groups.length > 1 && (
                  <Field label="选择当前服务器对应的一组">
                    <select
                      value={active}
                      onChange={(e) => {
                        setActive(Number(e.target.value));
                        setError('');
                      }}
                    >
                      {groups.map((g, i) => (
                        <option key={i} value={i}>
                          {i + 1} · {g.name || new URL(g.lines[0].url).hostname}（{g.lines.length} 条）
                        </option>
                      ))}
                    </select>
                  </Field>
                )}
                {groups.map((group, index) => {
                  if (single && index !== active) return null;
                  const lines = selected(group);
                  return (
                    <section key={index} className="line-selection text-import-group">
                      {!single && (
                        <Field label={`服务器 ${index + 1} 名称`} optional>
                          <input
                            maxLength={100}
                            value={group.name ?? ''}
                            disabled={busy}
                            placeholder={new URL((lines[0] ?? group.lines[0]).url).hostname}
                            onChange={(e) =>
                              setPreview({
                                ...preview,
                                groups: groups.map((g) => (g === group ? { ...g, name: e.target.value } : g)),
                              })
                            }
                          />
                        </Field>
                      )}
                      <div className="line-selection-list">
                        {group.lines.map((line) => (
                          <label key={line.url}>
                            <input
                              type="checkbox"
                              checked={!excluded.has(line)}
                              disabled={busy}
                              onChange={(e) => {
                                const next = new Set(excluded);
                                if (e.target.checked) next.delete(line);
                                else next.add(line);
                                setExcluded(next);
                                setError('');
                              }}
                            />
                            <span>
                              <strong>
                                {line.name}
                                {line === lines[0] && !(single && props.hasPrimary) && <em>主</em>}
                              </strong>
                              <small>{line.url}</small>
                            </span>
                          </label>
                        ))}
                      </div>
                    </section>
                  );
                })}
              </>
            )}
            {error && <Message tone="error">{error}</Message>}
          </div>
          <div className="modal-footer">
            <Button variant="secondary" type="button" onClick={requestClose} disabled={busy}>
              取消
            </Button>
            <Button type="submit" busy={busy} disabled={preview ? !total : !text.trim()}>
              {!preview ? (
                <>
                  <ScanText size={16} />
                  识别线路
                </>
              ) : (
                <>
                  <Check size={16} />
                  {single ? '填入线路' : `导入 ${included.length} 台服务器`}
                </>
              )}
            </Button>
          </div>
        </form>
      </Modal>
      {confirmation}
    </>
  );
}
