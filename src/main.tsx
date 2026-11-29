import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./globals.css";
import { ensurePersistentStorage } from "./store/media";

// 图片存在 IndexedDB（best-effort 存储），浏览器在磁盘紧张或清理站点数据时会整块回收，
// 表现为「系列、分镜、描述都还在，图全没了」。启动时先申请持久存储，别等丢了才发现。
void ensurePersistentStorage();

createRoot(document.getElementById("root")!).render(
  <StrictMode><App /></StrictMode>,
);
