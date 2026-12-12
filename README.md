# Libra

部署在 Cloudflare Workers 上的个人 Emby 管理台。集中维护账号和播放线路，一键导入播放器。即使 Emby 没有提供多线路接口，播放器也能从管理台获取你保存的线路。

支持 Libra、SenPlayer、EplayerX、Rex、小幻和 Hills。本项目与同名播放器相互独立。

## 部署

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/cloudberry99/libra)

1. 点击部署按钮，关联 GitHub 账号，为 `LIBRA_KV` 创建或选择 KV 命名空间。
2. 用 `openssl rand -hex 32` 生成随机密钥，将它填入 Worker 的运行时机密 `APP_SECRET`。
3. 使用 Node.js 24，构建命令填 `npm run build`，部署命令填 `npm run deploy`。
4. 打开部署后的首页，使用同一份密钥设置管理密码。以后用管理密码登录。

**请备份 KV 数据和 `APP_SECRET`。** 更新时沿用原来的 KV 绑定和密钥。更换密钥会导致已有数据无法解密。

<details>
<summary>查看部署示意图</summary>

![选择 GitHub 账号、KV 和部署密钥](docs/cloudflare-deploy.png)

</details>

<details>
<summary>使用命令行部署</summary>

```bash
git clone https://github.com/cloudberry99/libra.git
cd libra
npm ci
npx wrangler login
npx wrangler secret put APP_SECRET
npm run deploy
```

在提示时输入密钥。首次部署后按上面的第 4 步初始化。

</details>

## 添加服务器

在「我的服务器」填写主地址和账号，优先使用 HTTPS。可以手动添加备用线路，也可以点击「获取备用线路」，核对名称和顺序后保存。

- **批量导入**可从文本中识别地址。用单独一行 `---` 分隔不同服务器，每组首条选中的地址作为主线路。文本在浏览器内解析，账号密码需要手动填写。
- **从 JSON 添加**接受单个配置对象或数组。按主地址和用户名去重，跳过已有记录。

```json
{
  "type": "emby",
  "primary": { "url": "https://media.example.com" },
  "alternates": [{ "name": "备用线路", "url": "https://backup.example.com" }]
}
```

## 导入播放器

在服务器卡片上点击「导入播放器」，选择当前设备已安装的应用。

| 导入方式   | 播放器收到的内容                                                       |
| ---------- | ---------------------------------------------------------------------- |
| 直接导入   | 主线路和播放器协议支持的备用线路。                                     |
| 兼容多线路 | 一个管理台入口 `/lines/<后缀>`。播放器从这里获取后台已保存的全部线路。 |

EplayerX 和 Rex 请使用「直接导入」。Hills 的兼容多线路功能尚未验证。

播放器如未自动获取线路，可手动刷新。**入口本身不能播放，请先切换到主线路或备用线路。** 部分播放器在导入时会通过入口向主线路登录并读取媒体库信息。

每台服务器都有独立的随机后缀，可在导入弹窗中修改。持有入口地址的人可以读取线路列表，导入链接还可能包含账号密码，请勿分享。停用入口或更换后缀不会撤回播放器已保存的配置。请勿把旧后缀分配给其他服务器。

## 本地开发

使用 Node.js 24。将 `.dev.vars.example` 复制为 `.dev.vars`，填写独立的本地 `APP_SECRET`。

```bash
npm ci
npm run dev
```

提交前运行 `npm run format:check` 和 `npm run check`。新增播放器请参阅[适配指南](docs/add-player.md)。

[MIT 许可证](LICENSE) · [第三方声明](THIRD_PARTY_NOTICES.txt)
