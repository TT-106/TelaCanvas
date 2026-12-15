import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { type ReactNode, type ComponentProps, useEffect, useState } from "react";
import { GlassButton } from "./components/liquid-glass/glass-button";
import { GlassLayer } from "./components/liquid-glass/glass-layer";
import { GlassInput } from "./components/liquid-glass/glass-input";
import "./glass.css";

// The canvas reads sizes and attaches delegated handlers immediately after rendering.
const roots = new WeakMap<Element, Root>();
function mount(host: Element, contents: ReactNode) {
  let root = roots.get(host);
  if (!root) {
    root = createRoot(host);
    roots.set(host, root);
  }
  flushSync(() => root.render(contents));
}

function unmount(host: Element) {
  roots.get(host)?.unmount();
  roots.delete(host);
}

export function disposeControls(container: Element) {
  for (const host of container.querySelectorAll("[data-island]")) {
    unmount(host);
  }
}

// Paint the board before Chrome compiles the WebGL shaders. Only this child
// re-renders, so the native canvas keeps its listeners, icons and button state.
function ShellLayer(props: ComponentProps<typeof GlassLayer>) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setReady(true));
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return <GlassLayer {...props} disabled={!ready} />;
}

function surface(host: Element, contents: ReactNode, live = false) {
  host.setAttribute("data-glass-host", "");
  mount(
    host,
    <>
      <ShellLayer live={live} tint={0.76} blur={7} swell={false} pull={false} />
      {contents}
    </>,
  );
}

export function mountShell() {
  mount(
    document.querySelector("header")!,
    <>
      <div className="headerOptics" aria-hidden="true" data-glass-host="">
        <ShellLayer tint={0.62} blur={7} swell={false} pull={false} />
      </div>
      <Header />
    </>,
  );
  surface(document.querySelector("nav")!, <Dock />, true);
  surface(document.querySelector("footer")!, <Zoom />);
}

export function notify(host: HTMLElement, message: string) {
  host.hidden = false;
  host.setAttribute("data-glass-host", "");
  mount(
    host,
    <>
      <GlassLayer material="tinted" swell={false} pull={false} />
      {message}
    </>,
  );
}

function MenuButton({
  action,
  arg,
  node,
  label,
  icon,
}: {
  action: string;
  arg?: string;
  node?: string;
  label: string;
  icon: string;
}) {
  return (
    <button data-action={action} data-arg={arg} data-node={node}>
      <i data-lucide={icon} />
      {label}
    </button>
  );
}

export function renderPicker(
  host: Element,
  items: { key: string; label: string; icon: string }[],
  title?: string,
) {
  mount(
    host,
    <>
      {title && <small>{title}</small>}
      {items.map((item) => (
        <MenuButton
          key={item.key}
          action={title ? "place-node" : "insert-node"}
          arg={item.key}
          icon={item.icon}
          label={item.label}
        />
      ))}
    </>,
  );
}

export function nodeMenu(
  host: Element,
  node: {
    id: string;
    generator: boolean;
    review: boolean;
    gated: boolean;
    file: boolean;
    url?: string;
  },
) {
  mount(
    host,
    <>
      {node.review && <MenuButton action="review-one" node={node.id} icon="eye" label="AI 抽帧审片" />}
      {node.generator && (
        <>
          <MenuButton
            action="details-from-menu"
            node={node.id}
            icon="sliders-horizontal"
            label="工作流细节"
          />
          <MenuButton
            action="toggle-gate"
            node={node.id}
            icon="user"
            label={node.gated ? "取消人工审核" : "托管时需人工审核"}
          />
        </>
      )}
      {node.file && <MenuButton action="pick-from-menu" node={node.id} icon="upload" label="更换素材" />}
      {node.url && (
        <a href={node.url} target="_blank" rel="noreferrer">
          打开原文件 ↗
        </a>
      )}
      <MenuButton action="duplicate-node" node={node.id} icon="copy" label="复制节点" />
      <MenuButton action="remove-from-menu" node={node.id} icon="trash-2" label="删除节点" />
    </>,
  );
}

export function dialogTitle(host: Element, title: string, panel = false) {
  mount(
    host,
    <>
      {title}
      <div className="sp" />
      <GlassButton asChild material="tinted" className="glassClose bg-[var(--canvas)]" size="sm" pull={false}>
        <button aria-label={panel ? "关闭侧栏" : "关闭"} data-action={panel ? "close-panel" : "close-dialog"}>
          <i data-lucide="x" />
        </button>
      </GlassButton>
    </>,
  );
}

// Preserve native select keyboard navigation, labels and change events.
export function fields(container: Element) {
  for (const select of container.querySelectorAll<HTMLSelectElement>(
    "select:is(#scheme,#prefDock,#prefGrab,#prefBackground,#sourceType,#dsModel,#writingTarget)",
  )) {
    const host = document.createElement("div");
    host.dataset.island = "";
    host.dataset.glassHost = "";
    host.className = "glassField";
    select.replaceWith(host);
    mount(
      host,
      <>
        <GlassLayer material="tinted" swell={false} pull={false} />
        <select id={select.id} data-change={select.dataset.change} defaultValue={select.value}>
          {Array.from(select.options, (o) => (
            <option key={o.value} value={o.value}>
              {o.text}
            </option>
          ))}
        </select>
      </>,
    );
  }
  for (const host of container.querySelectorAll<HTMLElement>("[data-input-id]")) {
    const id = host.dataset.inputId;
    mount(
      host,
      <GlassInput
        id={id}
        className="glassField bg-[var(--canvas)] w-full"
        type={id === "secret" ? "password" : "text"}
        autoComplete={id === "secret" ? "new-password" : "off"}
        clearable={false}
        material="tinted"
      />,
    );
  }
}

function Header() {
  return (
    <>
      <b className="logo">
        <svg width="28" height="28" viewBox="0 0 28 28">
          <rect width="28" height="28" rx="8" fill="#111111" />
          <path d="M6 9h17M10 13h10M15 10l-4 11" stroke="white" strokeWidth="2.8" />
        </svg>
        Tela
      </b>
      <span className="sep"></span>
      <button id="boards" data-action="toggle-boards"></button>
      <button id="saved" className="saveState" data-action="retry-save" title="画布保存在当前浏览器">
        本地保存
      </button>
      <button title="素材库" aria-controls="vault" aria-label="素材库" data-action="open-lib">
        <i data-lucide="folder-open"></i>
        <span className="commandText">素材库</span>
      </button>
      <div className="sp"></div>
      <button title="导演" aria-label="导演" data-action="director-home">
        <i data-lucide="clapperboard"></i>
        <span className="commandText">导演</span>
      </button>
      <button title="历史" aria-label="历史" data-action="history-panel">
        <i data-lucide="history"></i>
        <span className="commandText">历史</span>
      </button>
      <span className="sep"></span>
      <button data-action="services" id="health">
        服务
      </button>
      <button id="stats" aria-label="设备监控" data-action="hardware">
        正在读取设备…
      </button>
      <button title="全局设置" aria-label="全局设置" data-action="preferences">
        <i data-lucide="settings"></i>
      </button>
    </>
  );
}

function Dock() {
  return (
    <>
      <button
        data-glass-host=""
        className="dark"
        title="添加节点"
        aria-label="添加节点"
        data-action="menu"
        popoverTarget="nodePicker"
      >
        <ShellLayer material="tinted" pull={false} />
        <i data-lucide="plus"></i>
        <span className="dockLabel">添加节点</span>
      </button>
      <button title="导入素材" aria-label="导入素材" data-action="add" data-arg="file">
        <i data-lucide="image-plus"></i>
        <span className="dockLabel">导入素材</span>
      </button>
      <button title="添加提示词" aria-label="添加提示词" data-action="add" data-arg="text">
        <i data-lucide="type"></i>
        <span className="dockLabel">提示词</span>
      </button>
      <hr />
      <button title="撤销 (Ctrl+Z)" aria-label="撤销" data-action="undo">
        <i data-lucide="undo-2"></i>
        <span className="dockLabel">撤销</span>
      </button>
      <button title="重做 (Ctrl+Y)" aria-label="重做" data-action="redo">
        <i data-lucide="redo-2"></i>
        <span className="dockLabel">重做</span>
      </button>
      <button title="整理画布" aria-label="整理画布" data-action="layout">
        <i data-lucide="layout-dashboard"></i>
      </button>
      <hr />
      <button title="生成结果" aria-label="生成结果" data-action="history-panel">
        <i data-lucide="gallery-vertical-end"></i>
        <span className="dockLabel">生成结果</span>
      </button>
      <button
        id="dock"
        title="工具栏位置"
        aria-label="工具栏位置"
        aria-controls="positions"
        aria-expanded="false"
      >
        <i data-lucide="settings-2"></i>
        <span className="dockLabel">换边</span>
      </button>
      <div id="positions" hidden>
        <small>工具栏位置</small>
        <button data-side="top">上方</button>
        <button data-side="bottom">下方</button>
        <button data-side="left">左侧</button>
        <button data-side="right">右侧</button>
      </div>
    </>
  );
}

function Zoom() {
  return (
    <>
      <button aria-label="缩小" data-action="zoom" data-arg="0.85">
        −
      </button>
      <button title="恢复到 100%" data-action="actual-size" id="scale"></button>
      <button aria-label="放大" data-action="zoom" data-arg="1.18">
        ＋
      </button>
      <button title="适应画布" aria-label="适应画布" data-action="fit">
        <i data-lucide="maximize"></i>
      </button>
    </>
  );
}

export function settingsTabs(host: HTMLElement) {
  mount(
    host,
    ["外观", "提示词模型", "Tela Studio", "环境安装"].map((label, i) => (
      <button key={label} role="tab" id={"settingsTab" + i} data-action="pref-tab" data-arg={i}>
        <span className="tabOptics" aria-hidden="true" data-glass-host="">
          <GlassLayer material="tinted" pull={false} swell={false} />
        </span>
        {label}
      </button>
    )),
  );
}
