import { RefreshCw } from 'lucide-react';
import { lineURL } from '../../shared/lines';
import { IconButton } from './ui';

export function LineSuffixField({
  suffix,
  setSuffix,
  original,
  autoFocus = false,
}: {
  suffix: string;
  setSuffix: (value: string) => void;
  original?: string;
  autoFocus?: boolean;
}) {
  return (
    <div className="line-suffix">
      <label htmlFor="line-suffix" className="field-label">
        线路后缀
      </label>
      <div className="input-with-action">
        <input
          id="line-suffix"
          autoFocus={autoFocus}
          onFocus={autoFocus ? (event) => event.target.select() : undefined}
          value={suffix}
          onChange={(event) => setSuffix(event.target.value)}
          required
          maxLength={64}
          spellCheck={false}
          autoCapitalize="none"
          autoComplete="off"
        />
        <IconButton label="随机生成后缀" onClick={() => setSuffix(crypto.randomUUID())}>
          <RefreshCw size={16} />
        </IconButton>
      </div>
      <p className="field-note">{lineURL(window.location.origin, suffix.trim().toLowerCase())}</p>
      <p className="field-note">
        可使用英文、数字、短横线和下划线，不区分大小写。知道地址就能查看线路，建议保留随机后缀。
        {original !== undefined &&
          suffix.trim().toLowerCase() !== original &&
          '更改后需重新导入，请勿将旧后缀分配给其他服务器。'}
      </p>
    </div>
  );
}
