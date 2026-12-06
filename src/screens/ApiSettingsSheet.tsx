import { useEffect, useRef, useState } from "react";
import { FlaskConical, KeyRound, LoaderCircle, X } from "lucide-react";
import { testConnection, type TestResult } from "../api";
import type { ApiSettings } from "../types";
import { Dialog, Field } from "../ui/shared";

const PROVIDERS = [
  {
    name: "OpenAI",
    endpoint: "https://api.openai.com/v1/chat/completions",
    model: "gpt-4o-mini",
  },
  {
    name: "DeepSeek",
    endpoint: "https://api.deepseek.com/v1/chat/completions",
    model: "deepseek-chat",
  },
  {
    name: "Moonshot Kimi",
    endpoint: "https://api.moonshot.cn/v1/chat/completions",
    model: "moonshot-v1-8k",
  },
  {
    name: "智谱 GLM",
    endpoint: "https://open.bigmodel.cn/api/paas/v4/chat/completions",
    model: "glm-4-flash",
  },
  {
    name: "通义千问",
    endpoint:
      "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions",
    model: "qwen-plus",
  },
  {
    name: "SiliconFlow",
    endpoint: "https://api.siliconflow.cn/v1/chat/completions",
    model: "deepseek-ai/DeepSeek-V3",
  },
  { name: "自定义", endpoint: "", model: "" },
];
export function ApiSettingsSheet({
  initial,
  onClose,
  onSave,
}: {
  initial: ApiSettings;
  onClose: () => void;
  onSave: (settings: ApiSettings, tested: boolean) => void;
}) {
  const [value, setValue] = useState(initial);
  const [provider, setProvider] = useState(
    PROVIDERS.find((item) => item.endpoint === initial.endpoint)?.name ||
      "自定义",
  );
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestResult | null>(null);
  const testController = useRef<AbortController | null>(null);
  const dirty = JSON.stringify(value) !== JSON.stringify(initial);
  const close = () => {
    if (testing) testController.current?.abort();
    if (!dirty || window.confirm("API 设置还没有保存，确定关闭？")) onClose();
  };
  useEffect(() => () => testController.current?.abort(), []);
  const update = (next: ApiSettings) => {
    setValue(next);
    setTestResult(null);
  };
  const applyProvider = (name: string) => {
    const next = PROVIDERS.find((item) => item.name === name);
    if (!next) return;
    setProvider(name);
    update({ endpoint: next.endpoint, model: next.model, apiKey: "" });
  };
  const updateEndpoint = (endpoint: string) => {
    let domainChanged = false;
    try {
      domainChanged =
        new URL(endpoint).origin !== new URL(value.endpoint).origin;
    } catch {
      domainChanged = endpoint !== value.endpoint;
    }
    setProvider("自定义");
    update({ ...value, endpoint, apiKey: domainChanged ? "" : value.apiKey });
  };
  const runTest = async () => {
    setTesting(true);
    setTestResult(null);
    const requestController = new AbortController();
    testController.current = requestController;
    try {
      const result = await testConnection(value, requestController.signal);
      if (!requestController.signal.aborted) setTestResult(result);
    } catch (error) {
      if (!requestController.signal.aborted)
        setTestResult({
          ok: false,
          detail: error instanceof Error ? error.message : "连接测试失败",
        });
    } finally {
      setTesting(false);
    }
  };
  return (
    <Dialog label="对话 API 设置" className="api-sheet" onClose={close}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSave(
            {
              ...value,
              endpoint: value.endpoint.trim(),
              apiKey: value.apiKey.trim(),
              model: value.model.trim(),
            },
            !!testResult?.ok,
          );
        }}
      >
        <header className="editor-header">
          <button
            type="button"
            className="icon-button"
            onClick={close}
            aria-label="关闭对话设置"
          >
            <X size={20} />
          </button>
          <div>
            <span className="small-label">CONNECT YOUR BARTENDER</span>
            <h2>对话设置</h2>
          </div>
          <KeyRound size={21} />
        </header>
        <div className="editor-content">
          <p className="editor-lead">
            连接 OpenAI 兼容接口，开启自由对话。没有密钥也可以使用离线配方推荐。
          </p>
          <Field label="提供商">
            <select
              value={provider}
              onChange={(event) => applyProvider(event.target.value)}
              disabled={testing}
            >
              {PROVIDERS.map((item) => (
                <option key={item.name}>{item.name}</option>
              ))}
            </select>
          </Field>
          <Field label="接口地址">
            <input
              type="url"
              required
              value={value.endpoint}
              onChange={(event) => updateEndpoint(event.target.value)}
              placeholder="https://…/chat/completions"
              disabled={testing}
            />
          </Field>
          <Field label="模型名称">
            <input
              required
              value={value.model}
              onChange={(event) =>
                update({ ...value, model: event.target.value })
              }
              placeholder="填写服务商提供的模型名称"
              disabled={testing}
            />
          </Field>
          <Field label="API 密钥">
            <input
              type="password"
              autoComplete="off"
              value={value.apiKey}
              onChange={(event) =>
                update({ ...value, apiKey: event.target.value })
              }
              placeholder="留空使用离线推荐"
              disabled={testing}
            />
          </Field>
          <p className="settings-note">
            切换提供商或接口域名时会清空密钥，请填写对应平台的密钥。密钥保存在本机，导出备份时不会包含。
          </p>
          <button
            type="button"
            className="button outline test-button"
            disabled={
              testing ||
              !value.apiKey.trim() ||
              !value.endpoint.trim() ||
              !value.model.trim()
            }
            onClick={runTest}
          >
            {testing ? (
              <LoaderCircle className="spin" size={17} />
            ) : (
              <FlaskConical size={17} />
            )}
            {testing ? "正在测试连接…" : "测试连接"}
          </button>
          {testResult && (
            <div
              className={`test-result ${testResult.ok ? "ok" : "fail"}`}
              role="status"
            >
              {testResult.detail}
            </div>
          )}
          <button
            type="submit"
            className="button primary editor-submit"
            disabled={testing}
          >
            保存设置
          </button>
        </div>
      </form>
    </Dialog>
  );
}
