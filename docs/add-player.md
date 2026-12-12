# 添加播放器支持

播放器协议、图标和展示顺序都在 `src/shared` 下维护。登录页和导入弹窗共用一份注册表。

## 1. 编写适配器

在 [players/](../src/shared/players/) 中新建以播放器 ID 命名的 TypeScript 文件。以下示例演示如何传入主地址，实际参数以播放器协议为准。

```ts
import { embyQuery, type PlayerAdapter } from './adapter';

export const example: PlayerAdapter = {
  name: 'Example',
  icon: 'example.webp',
  initial: 'E',
  color: 'blue',
  lineSupport: 'unverified',
  build(config) {
    const { params, put } = embyQuery(config);
    put('address', config.primary.url);
    return { url: `example://import?${params}` };
  },
};
```

[embyQuery](../src/shared/players/adapter.ts) 已写入类型和账号信息。`put` 会编码原始值，保留空字符串并跳过 `undefined`。支持备用线路时可参考 [SenPlayer](../src/shared/players/senplayer.ts)。

兼容模式下，`config.primary.url` 已是完整入口地址，备用线路已移除。请保留子路径，避免重复拼接。

| `lineSupport` | 选择条件                                                                       |
| ------------- | ------------------------------------------------------------------------------ |
| `supported`   | 已验证导入、获取线路和切换播放。                                               |
| `unverified`  | 协议可传入路径，尚未完成验证。                                                 |
| `unsupported` | 无法兼容。填写 `lineSupportNote`，不支持子路径时可复用 `SUBPATH_IMPORT_NOTE`。 |

## 2. 添加图标并注册

- 将图标放进 [players/icons/](../src/shared/players/icons/)，在 [第三方声明](../THIRD_PARTY_NOTICES.txt) 记录来源。支持 WebP、PNG 和 SVG。省略 `icon` 时显示首字母。
- 在 [players.ts](../src/shared/players.ts) 导入适配器并加入 `adapters`。注册顺序即展示顺序，首项是默认播放器。

## 3. 测试并提交 PR

在 `tests/` 添加协议测试，覆盖两种导入方式、子路径、特殊字符和空密码。使用虚构数据，避免在日志或截图中暴露真实地址和凭据。

```bash
npm ci
npm run format:check
npm run check
npx playwright install chromium
npm run test:browser
```

在 PR 中注明协议来源、实测平台和客户端版本，列出尚未验证的功能。
