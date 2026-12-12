import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowUpRight, Check, Copy, Pencil, Server, ShieldCheck } from 'lucide-react';
import type { CatalogWrite, ServerRecord } from '../../shared/types';
import { PLAYERS, playerLink, lineEntryConfig } from '../../shared/players';
import { Button, IconButton, Message } from '../components/ui';
import { Modal } from '../components/Modal';
import { PlayerIcon } from '../components/PlayerIcon';
import { lineSuffixOf, validateLineSuffix } from '../../shared/lines';
import { LineSuffixField } from '../components/LineSuffixField';
import { api, errorMessage } from '../api';
import { useEditorClose } from '../useEditorClose';
import { titleOf } from '../helpers';

export function ImportDialog({
  server,
  catalogRevision,
  save,
  close,
  copy,
}: {
  server: ServerRecord;
  catalogRevision: string;
  save: (record: CatalogWrite<ServerRecord>) => void;
  close: () => void;
  copy: (value: string) => void;
}) {
  const [selected, setSelected] = useState(PLAYERS[0]);
  const [remote, setRemote] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const original = lineSuffixOf(server);
  const changed = draft !== null && draft.trim().toLowerCase() !== original;
  const { requestClose, confirmation } = useEditorClose(changed ? draft : null, close, busy);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!changed || busy) return;
    setBusy(true);
    try {
      const lineSuffix = validateLineSuffix(draft);
      const result = await api<CatalogWrite<ServerRecord>>(`/api/servers/${server.id}`, 'PUT', {
        lineSuffix,
        version: server.version,
        catalogRevision,
      });
      save(result);
      setDraft(null);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  const config = remote ? lineEntryConfig(server, window.location.origin) : server.config;
  const link =
    remote && !server.enabled ? { url: '' } : playerLink(selected.id, config, remote ? 'lines' : 'direct');
  const warningRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    warningRef.current?.scrollIntoView({ block: 'nearest' });
  }, [link.warning, draft]);
  return (
    <>
      <Modal title="打开喜欢的播放器" subtitle="选择应用，将这份连接配置带过去。" close={requestClose}>
        <div className="modal-body">
          <div className="segmented" role="group" aria-label="导入方式">
            <button
              type="button"
              className={!remote ? 'active' : ''}
              aria-pressed={!remote}
              disabled={draft !== null}
              onClick={() => setRemote(false)}
            >
              直接导入
            </button>
            <button
              type="button"
              className={remote ? 'active' : ''}
              aria-pressed={remote}
              onClick={() => setRemote(true)}
            >
              兼容多线路
            </button>
          </div>
          {remote &&
            (server.enabled ? (
              <Message>
                播放器会导入当前管理后台的线路入口地址，并从该地址自动获取这台服务器已保存的全部线路。
                {!server.config.alternates?.length && '当前只保存了主线路。'}
                入口本身不能播放，请先切换线路。
                {server.config.primary.url.startsWith('http:') && '主线路使用 HTTP，登录信息将明文传输。'}
              </Message>
            ) : (
              <Message tone="error">线路入口已停用。请先在服务器卡片上启用，或选择直接导入。</Message>
            ))}
          <div className="import-server">
            <span className="server-art">
              <Server size={25} />
            </span>
            <div>
              <div className="import-server-heading">
                <strong>{titleOf(server)}</strong>
                {remote && server.enabled && draft === null && (
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      setError('');
                      setDraft(original);
                    }}
                  >
                    <Pencil size={13} />
                    编辑后缀
                  </button>
                )}
              </div>
              <p>
                {draft !== null
                  ? '修改线路入口后缀'
                  : remote && !server.enabled
                    ? '线路入口已停用'
                    : config.primary.url}
              </p>
            </div>
            {draft === null &&
              (remote && server.enabled ? (
                <IconButton label="复制入口地址" onClick={() => copy(config.primary.url)}>
                  <Copy size={16} />
                </IconButton>
              ) : (
                <span className="pill">Emby</span>
              ))}
          </div>
          {draft !== null ? (
            <form onSubmit={submit} id="edit-suffix" aria-busy={busy}>
              <fieldset className="server-editor-fields" disabled={busy}>
                <LineSuffixField
                  suffix={draft}
                  original={original}
                  autoFocus
                  setSuffix={(value) => {
                    setDraft(value);
                    setError('');
                  }}
                />
                {error && <Message tone="error">{error}</Message>}
              </fieldset>
            </form>
          ) : (
            <>
              <div className="player-grid">
                {PLAYERS.map((item) => (
                  <button
                    key={item.id}
                    className={`player-option ${selected.id === item.id ? 'selected' : ''}`}
                    onClick={() => setSelected(item)}
                    aria-pressed={selected.id === item.id}
                  >
                    <PlayerIcon player={item} />
                    <strong>{item.name}</strong>
                    {selected.id === item.id && <Check size={15} className="player-check" />}
                  </button>
                ))}
              </div>
              {link.warning && (
                <div className="player-link-warning" ref={warningRef}>
                  <Message tone="error">{link.warning}</Message>
                </div>
              )}
              <div className="import-note">
                <ShieldCheck size={18} />
                <p>
                  导入链接包含账号信息，请妥善保管。需在当前设备安装对应播放器；各播放器支持的字段可能不同。
                </p>
              </div>
            </>
          )}
        </div>
        <div className="modal-footer">
          {draft !== null ? (
            <>
              <Button type="button" variant="secondary" disabled={busy} onClick={() => setDraft(null)}>
                取消
              </Button>
              <Button type="submit" form="edit-suffix" busy={busy} disabled={!changed}>
                <Check size={16} />
                保存后缀
              </Button>
            </>
          ) : (
            <>
              <Button variant="secondary" type="button" disabled={!link.url} onClick={() => copy(link.url)}>
                <Copy size={16} />
                复制导入链接
              </Button>
              {link.url ? (
                <a className="button primary" href={link.url} rel="noreferrer">
                  打开 {selected.name}
                  <ArrowUpRight size={17} />
                </a>
              ) : (
                <Button disabled>
                  {remote && !server.enabled
                    ? '入口已停用'
                    : remote && selected.lineSupport === 'unsupported'
                      ? '不支持兼容多线路'
                      : '暂时无法导入'}
                </Button>
              )}
            </>
          )}
        </div>
      </Modal>
      {confirmation}
    </>
  );
}
