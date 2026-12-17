import { useEffect, useRef, useState } from "react";
import { ChevronRight, LoaderCircle, RotateCcw, Send, Settings2, Trash2, X } from "lucide-react";
import { postChatCompletion } from "../api";
import { allowedRecipes, linkRecipes, missingFor, recommend, selectRecipeContext } from "../domain";
import { storage } from "../storage";
import { saveApiSettings } from "../keyVault";
import { Markdown } from "../Markdown";
import type { ApiSettings, ChatRecord, Recipe } from "../types";
import { Notify, PageHeader, romanNumeral } from "../ui/shared";
import { RecipeRow } from "../ui/RecipeVisuals";
import { ApiSettingsSheet } from "./ApiSettingsSheet";

type DisplayMessage = ChatRecord;
export function Bartender({
  recipes,
  pantry,
  onSelect,
  notify,
  active,
}: {
  recipes: Recipe[];
  pantry: string[];
  onSelect: (recipe: Recipe, question: string) => void;
  notify: Notify;
  active: boolean;
}) {
  const [messages, setMessages] = useState<DisplayMessage[]>(storage.getChat);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [settings, setSettings] = useState<ApiSettings>(storage.getApi);
  const [tested, setTested] = useState(() => !!settings.lastTest?.ok);
  const [showSettings, setShowSettings] = useState(false);
  const [failure, setFailure] = useState("");
  /** The reply so far while it streams in (desktop and web). */
  const [draft, setDraft] = useState("");
  const controller = useRef<AbortController | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const lastRequest = useRef<DisplayMessage[]>([]);
  // Follow a streaming reply unless the reader has scrolled up to read.
  const following = useRef(true);
  const pendingDraft = useRef<string | null>(null);
  const draftFrame = useRef(0);
  useEffect(() => {
    if (active && following.current)
      bodyRef.current?.scrollTo({
        top: bodyRef.current.scrollHeight,
        behavior: "smooth",
      });
  }, [messages, loading, active]);
  useEffect(() => {
    const body = bodyRef.current;
    if (draft && active && body && following.current)
      body.scrollTop = body.scrollHeight;
  }, [draft, active]);
  useEffect(
    () => () => {
      controller.current?.abort();
      cancelAnimationFrame(draftFrame.current);
    },
    [],
  );
  /** Called after the reader scrolls by hand (wheel, touch, keys, scrollbar). */
  const noteReaderScroll = () =>
    requestAnimationFrame(() => {
      const body = bodyRef.current;
      if (body)
        following.current =
          body.scrollHeight - body.scrollTop - body.clientHeight < 80;
    });
  /** At most one re-render per frame, however fast the pieces arrive. */
  const showDraft = (text: string) => {
    pendingDraft.current = text;
    if (draftFrame.current) return;
    draftFrame.current = requestAnimationFrame(() => {
      draftFrame.current = 0;
      if (pendingDraft.current !== null) setDraft(pendingDraft.current);
    });
  };
  const clearDraft = () => {
    cancelAnimationFrame(draftFrame.current);
    draftFrame.current = 0;
    pendingDraft.current = null;
    setDraft("");
  };
  useEffect(() => storage.saveChat(messages), [messages]);
  useEffect(() => {
    if (!loading) return;
    const started = Date.now();
    setElapsed(0);
    const timer = window.setInterval(
      () => setElapsed(Math.floor((Date.now() - started) / 1000)),
      1000,
    );
    return () => window.clearInterval(timer);
  }, [loading]);
  const rememberWorking = () => {
    if (tested) return;
    setTested(true);
    const next: ApiSettings = {
      ...settings,
      lastTest: {
        ok: true,
        detail: "对话请求成功",
        testedAt: new Date().toISOString(),
      },
    };
    if (storage.saveApi(next).ok) setSettings(next);
  };
  const request = async (next: DisplayMessage[]) => {
    const requestController = new AbortController();
    controller.current = requestController;
    following.current = true;
    setLoading(true);
    setFailure("");
    lastRequest.current = next;
    try {
      const context = selectRecipeContext(
        next[next.length - 1]?.content || "",
        recipes,
        pantry,
      );
      let contextIds: string[] = [];
      try {
        contextIds = (
          (JSON.parse(context) as { recipes?: { id: string }[] }).recipes || []
        ).map((item) => item.id);
      } catch {
        /* The context is only used to rank linked recipes. */
      }
      const answer = await postChatCompletion(
        settings,
        next.slice(-12).map(({ role, content }) => ({ role, content })),
        pantry,
        context,
        requestController.signal,
        (text) => {
          if (!requestController.signal.aborted) showDraft(text);
        },
      );
      if (!requestController.signal.aborted) {
        const recipeIds = linkRecipes(answer, allowedRecipes(next[next.length - 1].content, recipes, pantry), contextIds);
        setMessages([
          ...next,
          {
            role: "assistant",
            content: answer,
            ...(recipeIds.length ? { recipeIds } : {}),
          },
        ]);
        rememberWorking();
      }
    } catch (error) {
      if (!requestController.signal.aborted)
        setFailure(
          error instanceof Error ? error.message : "连接失败，请检查设置后重试",
        );
    } finally {
      if (controller.current === requestController) {
        setLoading(false);
        clearDraft();
        controller.current = null;
      }
    }
  };
  const send = async (preset?: string) => {
    const question = (preset ?? input).trim();
    if (!question || loading) return;
    const next = [...messages, { role: "user" as const, content: question }];
    following.current = true;
    setMessages(next);
    setInput("");
    setFailure("");
    if (settings.apiKey.trim()) {
      await request(next);
      return;
    }
    const { recipes: recommendations, understood } = recommend(
      question,
      recipes,
      pantry,
      4,
    );
    const content = !recommendations.length
      ? "配方库里暂时没有同时满足这些条件的配方。试试放宽风味要求，或换一种基酒。"
      : understood
        ? `根据你的要求，挑了 ${recommendations.length} 杯配方。点开看看比例和步骤${pantry.length ? "，缺少的原料也会一起列出" : ""}。`
        : `先随手挑了 ${recommendations.length} 杯${pantry.length ? "你手边比较好做的" : "不同风格的"}。想更准一点，可以说说风味（酸甜、清爽、苦、奶香）、基酒、原料，或者场合（夏天、餐后、聚会）。`;
    setMessages([
      ...next,
      {
        role: "assistant",
        content,
        recipeIds: recommendations.map((item) => item.id),
      },
    ]);
  };
  const cancel = () => {
    controller.current?.abort();
    setLoading(false);
    clearDraft();
    setFailure("已停止生成。你可以重试这条消息。");
  };
  const clear = () => {
    if (messages.length && window.confirm("清空这段对话？")) {
      controller.current?.abort();
      setMessages([]);
      setFailure("");
      setLoading(false);
      clearDraft();
    }
  };
  return (
    <section className="screen chat-screen">
      <PageHeader
        eyebrow="A LITTLE GUIDANCE"
        title="今晚，想喝什么"
        description="从你的酒柜出发，聊聊风味、比例与灵感。"
        action={
          <div className="header-actions">
            <button
              className="icon-button"
              onClick={clear}
              aria-label="清空对话"
              disabled={!messages.length}
            >
              <Trash2 size={18} />
            </button>
            <button
              className="button outline"
              aria-label="对话设置"
              disabled={loading}
              onClick={() => setShowSettings(true)}
            >
              <Settings2 size={17} />
              <span>对话设置</span>
            </button>
          </div>
        }
      />
      <div className={`connection-state ${tested ? "online" : ""}`}>
        <span />
        {settings.apiKey
          ? tested
            ? "连接测试成功"
            : "API 已配置 · 尚未验证"
          : "离线推荐"}
        <span className="connection-detail">
          {settings.apiKey ? settings.model : "使用本地配方库，无需密钥"}
        </span>
      </div>
      <div
        className="chat-body"
        ref={bodyRef}
        onWheel={(event) => {
          if (event.deltaY < 0) following.current = false;
          else noteReaderScroll();
        }}
        onTouchMove={noteReaderScroll}
        onKeyUp={noteReaderScroll}
        onPointerUp={noteReaderScroll}
      >
        {!messages.length && (
          <div className="chat-welcome">
            <span className="bot-mark" aria-hidden="true">
              调<small>barkeep</small>
            </span>
            <span className="small-label">YOUR PERSONAL BARTENDER</span>
            <h2>从一点好奇开始。</h2>
            <p>告诉我手边有什么，或今天想要什么味道。</p>
            <div className="prompt-grid">
              {[
                "用我的酒柜能调什么？",
                "推荐一杯无酒精酸甜饮品",
                "来一杯清爽的金酒鸡尾酒",
                "不要金酒，推荐浓烈的经典",
              ].map((text, index) => (
                <button key={text} onClick={() => send(text)}>
                  <i>{romanNumeral(index + 1)}.</i>
                  {text}
                  <span aria-hidden="true">→</span>
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((message, index) => (
          <div key={index} className={`message ${message.role}`}>
            {message.role === "assistant" && (
              <span className="avatar" aria-hidden="true">
                调
              </span>
            )}
            <div className="message-content">
              {message.role === "assistant" ? (
                <div className="message-text markdown">
                  <Markdown text={message.content} />
                </div>
              ) : (
                <div className="message-text">{message.content}</div>
              )}
              {message.recipeIds && (
                <div className="chat-recipes">
                  {message.recipeIds.map((id) => {
                    const recipe = recipes.find((item) => item.id === id);
                    if (!recipe) return null;
                    const missing = missingFor(recipe, pantry);
                    return (
                      <RecipeRow
                        key={id}
                        recipe={recipe}
                        onClick={() => onSelect(recipe, messages[index - 1]?.content || "")}
                        aside={
                          pantry.length ? (
                            <span
                              className={missing.length ? "missing" : "ready"}
                            >
                              {missing.length
                                ? `缺 ${missing.join("、")}`
                                : "可调"}
                            </span>
                          ) : (
                            <ChevronRight size={16} />
                          )
                        }
                      />
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ))}
        {loading && draft && (
          <div className="message assistant streaming">
            <span className="avatar" aria-hidden="true">
              调
            </span>
            <div className="message-content">
              <div className="message-text markdown">
                <Markdown text={draft} />
              </div>
            </div>
          </div>
        )}
        {loading && !draft && (
          <div className="message assistant">
            <span className="avatar" aria-hidden="true">
              调
            </span>
            <div className="message-text thinking">
              <LoaderCircle className="spin" size={17} />
              正在寻找这杯的灵感…
              {elapsed >= 5 && (
                <span className="thinking-time">已等待 {elapsed} 秒</span>
              )}
            </div>
          </div>
        )}
        {failure && (
          <div className="chat-error" role="alert">
            <p>{failure}</p>
            <button
              className="text-button"
              onClick={() => request(lastRequest.current)}
              disabled={loading || !lastRequest.current.length}
            >
              <RotateCcw size={15} />
              重试
            </button>
          </div>
        )}
      </div>
      <form
        className="chat-input"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <textarea
          rows={1}
          aria-label="给调酒师的消息"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="问配方、风味，或说说你的原料…"
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              send();
            }
          }}
        />
        {loading ? (
          <button type="button" onClick={cancel} aria-label="停止生成">
            <X size={19} />
          </button>
        ) : (
          <button disabled={!input.trim()} aria-label="发送消息">
            <Send size={19} />
          </button>
        )}
      </form>
      <p className="chat-caption">
        {settings.apiKey
          ? "一次一杯，按需探索。"
          : "离线模式会按条件推荐本地配方；设置 API 后可进行自由对话。"}
      </p>
      {showSettings && (
        <ApiSettingsSheet
          initial={settings}
          onClose={() => setShowSettings(false)}
          onSave={async (value, wasTested) => {
            const unchanged =
              value.endpoint === settings.endpoint &&
              value.apiKey === settings.apiKey &&
              value.model === settings.model;
            const lastTest = wasTested
              ? {
                  ok: true,
                  detail: "连接测试成功",
                  testedAt: new Date().toISOString(),
                }
              : unchanged
                ? settings.lastTest
                : undefined;
            const next: ApiSettings = {
              endpoint: value.endpoint,
              apiKey: value.apiKey,
              model: value.model,
              ...(lastTest ? { lastTest } : {}),
            };
            const result = await saveApiSettings(next);
            if (!result.ok) {
              notify(result.error || "设置保存失败");
              return;
            }
            setSettings(next);
            setTested(!!lastTest?.ok);
            setShowSettings(false);
            notify("对话设置已保存");
          }}
        />
      )}
    </section>
  );
}
