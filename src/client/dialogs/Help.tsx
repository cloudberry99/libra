import { Check } from 'lucide-react';
import { Button, Message } from '../components/ui';
import { Modal } from '../components/Modal';

export function Help({ close }: { close: () => void }) {
  return (
    <Modal title="连接，其实很简单" subtitle="从服务器到播放器，三步就好。" close={close}>
      <div className="modal-body">
        <div className="help-step">
          <span>01</span>
          <div>
            <h3>整理你的服务器</h3>
            <p>添加 Emby 地址、账号和备用线路。密码会原样保留，重复的线路会自动合并。</p>
          </div>
        </div>
        <div className="help-step">
          <span>02</span>
          <div>
            <h3>打开喜欢的播放器</h3>
            <p>
              在服务器卡片点击「导入播放器」，选择已安装的应用。Libra 支持完整 v1
              配置，其余应用按各自的协议生成链接。
            </p>
          </div>
        </div>
        <div className="help-step">
          <span>03</span>
          <div>
            <h3>从播放器获取线路</h3>
            <p>
              如果服务器没有多线路接口，选择「兼容多线路」。在播放器中获取线路后，切换到主线路或备用线路再播放。
            </p>
          </div>
        </div>
        <Message>
          入口只用于登录和获取线路。请保管好入口地址和含有账号密码的导入链接。停用入口不会删除播放器已保存的线路。
        </Message>
        <p className="field-note">
          本工具与同名 Libra 播放器是独立项目。导入仅生成配置链接，不检测服务器连通性。
        </p>
      </div>
      <div className="modal-footer">
        <Button onClick={close}>
          明白了
          <Check size={16} />
        </Button>
      </div>
    </Modal>
  );
}
