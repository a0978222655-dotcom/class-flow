"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  Download,
  Smartphone,
  Share2,
  MoreVertical,
  WifiOff,
  CheckCircle2,
} from "lucide-react";
import { Button, Modal } from "./ui";

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}
interface PwaContext {
  installed: boolean;
  installing: boolean;
  install(): Promise<void>;
}
const Context = createContext<PwaContext>({
  installed: false,
  installing: false,
  install: async () => {},
});
const subscribeOnline = (listener: () => void) => {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
};
const standalone = () =>
  matchMedia("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;
const subscribeStandalone = (listener: () => void) => {
  const media = matchMedia("(display-mode: standalone)");
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
};
export function PwaProvider({ children }: { children: ReactNode }) {
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null),
    [installedNow, setInstalledNow] = useState(false),
    [installing, setInstalling] = useState(false),
    [guide, setGuide] = useState<"ios" | "other" | null>(null),
    [error, setError] = useState("");
  const installedMode = useSyncExternalStore(
    subscribeStandalone,
    standalone,
    () => false,
  );
  const online = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
  const installed = installedMode || installedNow;
  useEffect(() => {
    const before = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPromptEvent);
    };
    const done = () => {
      setInstalledNow(true);
      setPrompt(null);
      setGuide(null);
    };
    window.addEventListener("beforeinstallprompt", before);
    window.addEventListener("appinstalled", done);
    if (
      process.env.NODE_ENV === "production" &&
      "serviceWorker" in navigator &&
      window.isSecureContext
    ) {
      void navigator.serviceWorker
        .register((process.env.NEXT_PUBLIC_BASE_PATH || "") + "/sw.js", { scope: (process.env.NEXT_PUBLIC_BASE_PATH || "") + "/", updateViaCache: "none" })
        .catch(() => {
          setError("安裝功能暫時無法準備，請重新整理後再試。");
        });
    }
    return () => {
      window.removeEventListener("beforeinstallprompt", before);
      window.removeEventListener("appinstalled", done);
    };
  }, []);
  const install = useCallback(async () => {
    if (installed || installing) return;
    const ios =
      /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    if (!prompt || ios) {
      setGuide(ios ? "ios" : "other");
      return;
    }
    setInstalling(true);
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice.outcome === "accepted") {
        setInstalledNow(true);
        setGuide(null);
      }
      setPrompt(null);
    } catch {
      setError("請使用瀏覽器選單安裝，或重新整理後再試。");
      setGuide(ios ? "ios" : "other");
    } finally {
      setInstalling(false);
    }
  }, [prompt, installed, installing]);
  return (
    <Context.Provider value={{ installed, installing, install }}>
      {children}
      {!online && (
        <div className="connection-banner" role="status">
          <WifiOff size={20} />
          <span>目前沒有網路，無法儲存變更。請連線後重試。</span>
        </div>
      )}
      {guide && (
        <Modal title="安裝 ClassFlow" onClose={() => setGuide(null)}>
          <div className="install-guide">
            <div className="install-hero-icon">
              <Smartphone size={30} />
            </div>
            <h3>讓教學日常，隨手就能開啟。</h3>
            <p>
              安裝後，從手機桌面的 ClassFlow
              圖示開啟，就能在獨立視窗管理課程與收款。
            </p>
            {guide === "ios" ? (
              <>
                <h3>iPhone／iPad</h3>
                <ol>
                  <li>用 Safari 開啟目前這個 ClassFlow 網址。</li>
                  <li>
                    開啟 <Share2 size={16} />
                    「分享」選單，選「加入主畫面」。
                  </li>
                  <li>
                    若看到「以網頁 App 開啟」，請開啟此選項，再按「加入」。
                  </li>
                </ol>
              </>
            ) : (
              <>
                <h3>Android</h3>
                <ol>
                  <li>用 Chrome 開啟目前這個 ClassFlow 網址。</li>
                  <li>
                    開啟右上角 <MoreVertical size={16} />{" "}
                    選單，選「安裝應用程式」或「加入主畫面」。
                  </li>
                  <li>依畫面指示按「安裝」。</li>
                </ol>
                <p className="notice-muted">
                  電腦也能透過 Chrome 或 Edge 的網址列安裝圖示安裝。
                </p>
              </>
            )}
            {error && <div className="info-box">{error}</div>}
            <div className="info-box">
              使用時需要連網。請用 ClassFlow 的 Email
              與密碼登入；課程及財務資料由你的雲端帳號保存。
            </div>
            <Button onClick={() => setGuide(null)} className="full-width">
              知道了
            </Button>
          </div>
        </Modal>
      )}
    </Context.Provider>
  );
}
export function InstallAppButton({
  fullWidth = false,
}: {
  fullWidth?: boolean;
}) {
  const { installed, installing, install } = useContext(Context);
  if (installed) return null;
  return (
    <Button
      type="button"
      variant="secondary"
      busy={installing}
      onClick={() => void install()}
      className={fullWidth ? "full-width" : undefined}
    >
      <Download size={17} />
      安裝 ClassFlow
    </Button>
  );
}
export function InstallAppCard() {
  const { installed } = useContext(Context);
  return (
    <section className="panel install-card">
      <div className="install-card-icon">
        {installed ? <CheckCircle2 size={25} /> : <Smartphone size={25} />}
      </div>
      <div>
        <h2>{installed ? "ClassFlow App 已準備就緒" : "安裝到手機桌面"}</h2>
        <p>
          {installed
            ? "直接從桌面圖示開啟，隨時整理你的教學日常。"
            : "從桌面一點就開啟，用獨立視窗安排課程與追蹤收款。"}
        </p>
      </div>
      <InstallAppButton />
    </section>
  );
}
