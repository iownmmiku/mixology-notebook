import { test as base, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

const test = base.extend<{ browserErrors: string[]; noUpdateServers: void }>({
  // The daily update check must not reach the real servers; tests that need
  // them register their own routes, which take precedence.
  noUpdateServers: [
    async ({ page }, use) => {
      for (const host of ["raw.githubusercontent.com", "cdn.jsdelivr.net", "api.github.com"])
        await page.route(`https://${host}/**`, (route) => route.abort("internetdisconnected"));
      await use();
    },
    { auto: true },
  ],
  browserErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await use(errors);
      expect(errors, "the app should not throw browser errors").toEqual([]);
    },
    { auto: true },
  ],
});

async function navigate(page: Page, label: string) {
  await page.getByRole("button", { name: label, exact: true }).click();
}
async function seed(page: Page, values: Record<string, string>) {
  await page.addInitScript((entries) => {
    for (const [key, value] of Object.entries(entries)) {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
    }
  }, values);
}
async function openFlower(page: Page) {
  await page.getByLabel("搜索配方", { exact: true }).fill("花招");
  await page.getByRole("button", { name: "查看花招配方", exact: true }).click();
}

async function mockAndroidBackup(page: Page, failWrite = false) {
  await page.addInitScript((shouldFail) => {
    const nativeWindow = window as typeof window & {
      androidBridge?: object;
      Capacitor?: object;
      backupCalls?: {
        plugin: string;
        method: string;
        options: Record<string, unknown>;
      }[];
    };
    nativeWindow.androidBridge = {};
    nativeWindow.backupCalls = [];
    nativeWindow.Capacitor = {
      PluginHeaders: [
        {
          name: "Filesystem",
          methods: [{ name: "writeFile", rtype: "promise" }],
        },
        { name: "Share", methods: [{ name: "share", rtype: "promise" }] },
        {
          name: "App",
          methods: [
            { name: "addListener", rtype: "callback" },
            { name: "removeListener", rtype: "promise" },
          ],
        },
      ],
      nativeCallback: () => Promise.resolve("test-listener"),
      nativePromise: async (
        plugin: string,
        method: string,
        options: Record<string, unknown>,
      ) => {
        nativeWindow.backupCalls!.push({ plugin, method, options });
        if (plugin === "Filesystem") {
          if (shouldFail) throw new Error("设备缓存写入失败");
          return {
            uri: `file:///data/user/0/com.mixology.notebook/cache/${options.path}`,
          };
        }
        return { activityType: "test-save-target" };
      },
    };
  }, failWrite);
}

test("collected recipes keep source links, top-up amounts and fractional measures", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("搜索配方", { exact: true }).fill("自行车");
  await page
    .getByRole("button", { name: "查看自行车配方", exact: true })
    .click();
  await expect(page.getByRole("link", { name: /Liquor.com/ })).toHaveAttribute(
    "href",
    "https://www.liquor.com/recipes/bicicletta/",
  );
  const soda = page
    .locator(".ingredient-list > div")
    .filter({ has: page.getByText("苏打水", { exact: true }) });
  await expect(soda.locator("strong")).toHaveText("适量");
  await page.getByRole("button", { name: "增加份量", exact: true }).click();
  await expect(soda.locator("strong")).toHaveText("适量");
  await expect(
    page
      .locator(".ingredient-list > div")
      .filter({ has: page.getByText("干白葡萄酒", { exact: true }) })
      .locator("strong"),
  ).toHaveText("135 ml");
  await page.keyboard.press("Escape");
  await page.getByLabel("搜索配方", { exact: true }).fill("改良威士忌");
  await page
    .getByRole("button", { name: "查看改良威士忌鸡尾酒配方", exact: true })
    .click();
  const absinthe = page
    .locator(".ingredient-list > div")
    .filter({ has: page.getByText("苦艾酒", { exact: true }) });
  await expect(absinthe.locator("strong")).toHaveText("0.125 茶匙");
  await page.getByRole("button", { name: "增加份量", exact: true }).click();
  await expect(absinthe.locator("strong")).toHaveText("0.1875 茶匙");
});

test("new mocktails appear in the alcohol-free filter with preparation and provenance", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "无酒精", exact: true }).click();
  await page.getByLabel("搜索配方", { exact: true }).fill("石榴莫吉托");
  await page
    .getByRole("button", { name: "查看石榴莫吉托无酒精版配方", exact: true })
    .click();
  await expect(
    page.getByRole("link", { name: /BBC Good Food/ }),
  ).toHaveAttribute(
    "href",
    "https://www.bbcgoodfoodme.com/recipes/pomegranate-mojito-mocktail/",
  );
  await expect(page.getByText(/石榴籽分装进冰格/)).toBeVisible();
  await expect(page.getByText("166.7 ml", { exact: true })).toBeVisible();
});

test("catalog search, source and quantities work without horizontal overflow", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /酒单/ }),
  ).toBeVisible();
  await openFlower(page);
  await expect(page.getByText("7.5 ml", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /IBA/ })).toHaveAttribute(
    "href",
    "https://iba-world.com/iba-cocktail/hanky-panky/",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByLabel("搜索配方", { exact: true }).fill("不存在的鸡尾酒名字");
  await expect(page.getByText(/没有找到/)).toBeVisible();
});

test("legacy pantry accepts a specific whisky for a general highball", async ({
  page,
}) => {
  await seed(page, {
    "mixology-pantry-v1": JSON.stringify(["苏格兰威士忌", "苏打水"]),
  });
  await page.goto("/");
  await navigate(page, "我的酒柜");
  const highball = page
    .getByRole("button")
    .filter({ has: page.getByText("高球", { exact: true }) });
  await expect(highball).toBeVisible();
  await expect(highball).toContainText(/可调|已备齐|齐了/);
  await highball.click();
  await expect(page.getByText("45 ml", { exact: true })).toBeVisible();
});

test("offline recommendations respect the nonalcoholic condition and open a recipe", async ({
  page,
}) => {
  await page.goto("/");
  await navigate(page, "调酒师");
  await page.getByLabel("给调酒师的消息").fill("推荐一杯无酒精酸甜的酒");
  await page.getByRole("button", { name: "发送消息" }).click();
  const cards = page.locator(".message.assistant .recipe-row");
  await expect(cards).toHaveCount(4);
  for (let index = 0; index < 4; index++)
    await expect(cards.nth(index)).toContainText("无酒精");
  await cards.first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("favorites, making a drink and personal notes survive a reload", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("搜索配方", { exact: true }).fill("花招");
  await page.getByRole("button", { name: "收藏花招", exact: true }).click();
  await page.getByRole("button", { name: "查看花招配方", exact: true }).click();
  await page.getByLabel("个人口味笔记").fill("下次甜味美思减至 40 ml。");
  await page.getByRole("button", { name: "保存笔记", exact: true }).click();
  await page.getByRole("button", { name: /^开始调制/ }).click();
  const steps = page.getByLabel(/完成步骤 \d+/);
  for (let index = 0; index < (await steps.count()); index++)
    await steps.nth(index).click();
  await page
    .getByRole("button", { name: "完成，记入我的手册", exact: true })
    .click();
  await page.reload();
  await navigate(page, "我的手册");
  await expect(
    page
      .getByRole("button")
      .filter({ has: page.getByText("花招", { exact: true }) }),
  ).toBeVisible();
  await page.getByRole("button", { name: "最近调制", exact: true }).click();
  await page
    .getByRole("button")
    .filter({ has: page.getByText("花招", { exact: true }) })
    .click();
  await expect(page.getByLabel("个人口味笔记")).toHaveValue(
    "下次甜味美思减至 40 ml。",
  );
});

test("backup export excludes credentials and an invalid import changes nothing", async ({
  page,
}) => {
  await seed(page, {
    "mixology-pantry-v1": JSON.stringify(["青柠汁"]),
    "mixology-api-settings-v1": JSON.stringify({
      endpoint: "https://example.test/v1/chat/completions",
      apiKey: "test-only-private-key",
      model: "test-model",
    }),
  });
  await page.goto("/");
  await navigate(page, "我的手册");
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出备份", exact: true }).click();
  const download = await downloadEvent;
  const content = await readFile((await download.path())!, "utf8");
  const backup = JSON.parse(content);
  expect(backup.data.pantry).toEqual(["青柠汁"]);
  expect(content).not.toContain("test-only-private-key");
  const before = await page.evaluate(() =>
    localStorage.getItem("mixology-pantry-v1"),
  );
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByLabel("选择备份文件").setInputFiles({
    name: "invalid.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"version":2}'),
  });
  await expect(page.getByRole("status")).toContainText(/未更改|未改变|格式/);
  expect(
    await page.evaluate(() => localStorage.getItem("mixology-pantry-v1")),
  ).toBe(before);
});

test("Android backup writes a UTF-8 cache file and shares that file without credentials", async ({
  page,
}) => {
  await mockAndroidBackup(page);
  await seed(page, {
    "mixology-pantry-v1": JSON.stringify(["青柠汁"]),
    "mixology-api-settings-v1": JSON.stringify({
      endpoint: "https://example.test/v1/chat/completions",
      apiKey: "native-test-secret",
      model: "test-model",
    }),
  });
  await page.goto("/");
  await navigate(page, "我的手册");
  await page.getByRole("button", { name: "导出备份", exact: true }).click();
  await expect(page.getByRole("status")).toContainText(/备份已生成/);
  const calls = await page.evaluate(
    () =>
      (
        window as unknown as {
          backupCalls: {
            plugin: string;
            method: string;
            options: Record<string, unknown>;
          }[];
        }
      ).backupCalls,
  );
  const write = calls.find(
    (call) => call.plugin === "Filesystem" && call.method === "writeFile",
  );
  expect(write?.options).toMatchObject({
    directory: "CACHE",
    encoding: "utf8",
  });
  const content = String(write?.options.data);
  expect(JSON.parse(content).data.pantry).toEqual(["青柠汁"]);
  expect(content).not.toContain("native-test-secret");
  const share = calls.find(
    (call) => call.plugin === "Share" && call.method === "share",
  );
  expect(share?.options.files).toEqual([
    `file:///data/user/0/com.mixology.notebook/cache/${write?.options.path}`,
  ]);
});

test("Android cache write failure does not open share or claim that a backup was saved", async ({
  page,
}) => {
  await mockAndroidBackup(page, true);
  await page.goto("/");
  await navigate(page, "我的手册");
  await page.getByRole("button", { name: "导出备份", exact: true }).click();
  await expect(page.getByRole("status")).toContainText(/无法|失败/);
  const calls = await page.evaluate(
    () =>
      (window as unknown as { backupCalls: { plugin: string }[] }).backupCalls,
  );
  expect(calls.some((call) => call.plugin === "Share")).toBe(false);
  await expect(
    page.getByRole("button", { name: "导出备份", exact: true }),
  ).toBeEnabled();
});

test("switching providers clears an old key and custom provider can be selected", async ({
  page,
}) => {
  await seed(page, {
    "mixology-api-settings-v1": JSON.stringify({
      endpoint: "https://api.deepseek.com/v1/chat/completions",
      apiKey: "test-only-old-key",
      model: "deepseek-chat",
    }),
  });
  await page.goto("/");
  await navigate(page, "调酒师");
  await page.getByRole("button", { name: "对话设置", exact: true }).click();
  await page
    .getByLabel("提供商", { exact: true })
    .selectOption({ label: "OpenAI" });
  await expect(page.getByLabel("API 密钥", { exact: true })).toHaveValue("");
  await page
    .getByLabel("提供商", { exact: true })
    .selectOption({ label: "自定义" });
  await expect(
    page.getByLabel("提供商", { exact: true }).locator("option:checked"),
  ).toHaveText("自定义");
});

test("online chat uses bounded recipe context and handles a mocked provider response", async ({
  page,
}) => {
  await seed(page, {
    "mixology-api-settings-v1": JSON.stringify({
      endpoint: "https://example.test/v1/chat/completions",
      apiKey: "test-only-key",
      model: "test-model",
    }),
  });
  let submitted = false;
  await page.route(
    "https://example.test/v1/chat/completions",
    async (route) => {
      const body = route.request().postDataJSON();
      expect(body.messages[0].content.length).toBeLessThan(8500);
      expect(body.messages.at(-1).content).toBe("推荐一杯无酒精酸甜的酒");
      submitted = true;
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          choices: [
            { message: { content: "模拟回复：可以尝试无酒精青柠苏打。" } },
          ],
        }),
      });
    },
  );
  await page.goto("/");
  await navigate(page, "调酒师");
  await page.getByLabel("给调酒师的消息").fill("推荐一杯无酒精酸甜的酒");
  await page.getByRole("button", { name: "发送消息" }).click();
  await expect(
    page.getByText("模拟回复：可以尝试无酒精青柠苏打。", { exact: true }),
  ).toBeVisible();
  expect(submitted).toBe(true);
});

test("the bartender's reply shows while it is still being written", async ({
  page,
}) => {
  await seed(page, {
    "mixology-api-settings-v1": JSON.stringify({
      endpoint: "https://example.test/v1/chat/completions",
      apiKey: "test-only-key",
      model: "test-model",
    }),
  });
  // A provider that sends half the reply, then waits until the test lets it finish.
  await page.addInitScript(() => {
    const state = window as unknown as {
      streamRequested?: boolean;
      finishStream?: () => void;
    };
    const original = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      if (!String(input).startsWith("https://example.test/"))
        return original(input, init);
      state.streamRequested = JSON.parse(String(init?.body)).stream === true;
      const encoder = new TextEncoder();
      const event = (content: string) =>
        encoder.encode(
          `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`,
        );
      const body = new ReadableStream<Uint8Array>({
        async start(controller) {
          controller.enqueue(event("试试**内格"));
          controller.enqueue(event("罗尼**。"));
          await new Promise<void>((resolve) => {
            state.finishStream = resolve;
          });
          controller.enqueue(event("\n\n- 加冰搅拌"));
          controller.enqueue(encoder.encode("data: [DONE]\n\n"));
          controller.close();
        },
      });
      return new Response(body, {
        headers: { "content-type": "text/event-stream" },
      });
    };
  });
  await page.goto("/");
  await navigate(page, "调酒师");
  await page.getByLabel("给调酒师的消息").fill("推荐一杯苦一点的");
  await page.getByRole("button", { name: "发送消息" }).click();
  const draft = page.locator(".message.assistant.streaming");
  await expect(draft.locator("strong")).toHaveText("内格罗尼");
  await expect(page.getByRole("button", { name: "停止生成" })).toBeVisible();
  await page.evaluate(() =>
    (window as unknown as { finishStream: () => void }).finishStream(),
  );
  await expect(draft).toHaveCount(0);
  const reply = page.locator(".message.assistant").last();
  await expect(reply.locator(".markdown li")).toHaveText("加冰搅拌");
  await expect(reply.locator(".recipe-row")).toContainText("内格罗尼");
  await expect(page.getByRole("button", { name: "发送消息" })).toBeVisible();
  expect(
    await page.evaluate(
      () => (window as unknown as { streamRequested?: boolean }).streamRequested,
    ),
  ).toBe(true);
});

test("startup preserves damaged personal data and provides a recovery notice", async ({
  page,
}) => {
  await seed(page, { "mixology-custom-recipes-v1": "{broken-json" });
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("原始数据已保留");
  await navigate(page, "我的手册");
  expect(
    await page.evaluate(() =>
      localStorage.getItem("mixology-custom-recipes-v1"),
    ),
  ).toBe("{broken-json");
  await page.reload();
  expect(
    await page.evaluate(() =>
      localStorage.getItem("mixology-custom-recipes-v1"),
    ),
  ).toBe("{broken-json");
});

test("a new personal nonalcoholic recipe saves and survives a reload", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "新建配方", exact: true }).click();
  await page.getByLabel("配方名称").fill("测试青柠苏打");
  await page
    .getByLabel("分类", { exact: true })
    .selectOption({ label: "无酒精" });
  await page.getByLabel("材料 1 名称", { exact: true }).fill("青柠汁");
  await page
    .getByLabel("调制步骤 1", { exact: true })
    .fill("加冰搅拌，按口味加入苏打水。");
  await page
    .getByRole("button", { name: "保存到我的手册", exact: true })
    .click();
  await expect(
    page.getByRole("dialog", { name: "测试青柠苏打配方", exact: true }),
  ).toBeVisible();
  await page.reload();
  await page.getByLabel("搜索配方", { exact: true }).fill("测试青柠苏打");
  await expect(
    page.getByRole("button", { name: "查看测试青柠苏打配方", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "无酒精", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "查看测试青柠苏打配方", exact: true }),
  ).toBeVisible();
});

test("unsaved notes and recipe edits can be kept when closing is cancelled", async ({
  page,
}) => {
  await page.goto("/");
  await openFlower(page);
  await page.getByLabel("个人口味笔记").fill("尚未保存的草稿");
  let notePromptObserved = false;
  page.once("dialog", async (dialog) => {
    notePromptObserved = true;
    await dialog.dismiss();
  });
  await page.getByRole("button", { name: "编辑配方", exact: true }).click();
  expect(notePromptObserved).toBe(true);
  await expect(page.getByLabel("个人口味笔记")).toHaveValue("尚未保存的草稿");
  await page.getByRole("button", { name: "保存笔记", exact: true }).click();
  await page.getByRole("button", { name: "编辑配方", exact: true }).click();
  await page.getByLabel("配方名称").fill("未保存的新名字");
  let editPromptObserved = false;
  page.once("dialog", async (dialog) => {
    editPromptObserved = true;
    await dialog.dismiss();
  });
  await page.getByRole("button", { name: "关闭配方编辑", exact: true }).click();
  expect(editPromptObserved).toBe(true);
  await expect(page.getByLabel("配方名称")).toHaveValue("未保存的新名字");
});

test("online replies render Markdown, link library recipes and survive a reload", async ({
  page,
}) => {
  await seed(page, {
    "mixology-api-settings-v1": JSON.stringify({
      endpoint: "https://example.test/v1/chat/completions",
      apiKey: "test-only-key",
      model: "test-model",
    }),
  });
  await page.route("https://example.test/v1/chat/completions", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        choices: [
          {
            message: {
              content:
                "### 推荐\n\n试试**内格罗尼**，用古典杯。\n\n| 材料 | 用量 |\n|---|---|\n| 金酒 | 30 ml |\n\n- 加冰搅拌\n- 橙皮装饰",
            },
          },
        ],
      }),
    }),
  );
  await page.goto("/");
  await navigate(page, "调酒师");
  await page.getByLabel("给调酒师的消息").fill("推荐一杯苦一点的");
  await page.getByRole("button", { name: "发送消息" }).click();
  const reply = page.locator(".message.assistant").last();
  await expect(reply.locator(".markdown strong", { hasText: "内格罗尼" })).toBeVisible();
  await expect(reply.locator("table td").first()).toHaveText("金酒");
  await expect(reply.locator(".markdown")).not.toContainText("**");
  await expect(reply.locator(".recipe-row")).toHaveCount(1);
  await expect(reply.locator(".recipe-row")).toContainText("内格罗尼");
  await expect(page.getByText("连接测试成功")).toBeVisible();
  await page.reload();
  await navigate(page, "调酒师");
  await expect(
    page.locator(".message.assistant .recipe-row").first(),
  ).toContainText("内格罗尼");
  await expect(page.getByText("连接测试成功")).toBeVisible();
});

test("removing a pantry item can be undone and an empty pantry shows nothing nearly ready", async ({
  page,
}) => {
  await page.goto("/");
  await navigate(page, "我的酒柜");
  await expect(page.getByRole("heading", { name: /差一点就能调\s*0 杯/ })).toBeVisible();
  await page.getByRole("button", { name: "金酒", exact: true }).click();
  await page.getByRole("button", { name: "苦精与其他", exact: true }).click();
  await page.getByRole("button", { name: "安格仕苦精", exact: true }).click();
  await page.getByRole("button", { name: "移除金酒", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("已移除「金酒」");
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(page.getByRole("button", { name: "移除金酒", exact: true })).toBeVisible();
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("mixology-pantry-v1")!).data,
    ),
  ).toEqual(["金酒", "安格仕苦精"]);
});

test("home shelves lead into filtered lists and back", async ({ page }) => {
  await seed(page, {
    "mixology-pantry-v1": JSON.stringify(["白朗姆酒", "青柠汁", "糖浆"]),
  });
  await page.goto("/");
  const pantrySection = page.getByRole("region", { name: "用你的酒柜" });
  await expect(pantrySection).toContainText("3 种原料");
  await expect(pantrySection.getByRole("button", { name: "查看黛绮莉配方" })).toContainText(
    "可调",
  );

  const daily = page.getByRole("button", { name: /^今日一杯：/ });
  const firstPick = await daily.getAttribute("aria-label");
  await page.getByRole("button", { name: "换一杯", exact: true }).click();
  await expect(page.getByRole("button", { name: /^今日一杯：|^再来一杯/ })).toHaveCount(1);
  expect(
    await page.locator(".daily-open").getAttribute("aria-label"),
  ).not.toBe(firstPick);

  await pantrySection.getByRole("button", { name: /^全部 \d+ 杯/ }).click();
  const list = page.getByRole("region", { name: "配方列表" });
  await expect(list.getByRole("heading", { name: /现在就能调/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "去掉现在能调" })).toBeVisible();
  await expect(list.locator(".recipe-item")).not.toHaveCount(0);
  await expect(list.locator(".recipe-item:not(:has(.pantry-badge.ready))")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "按基酒" })).toHaveCount(0);

  await page.getByRole("button", { name: "返回", exact: true }).click();
  await expect(list.getByRole("heading", { name: /全部配方/ })).toBeVisible();
  await page.getByRole("button", { name: /^金酒，\d+ 杯$/ }).click();
  await expect(list.getByRole("heading", { name: /^金酒/ })).toBeVisible();
  for (const meta of await list.locator(".item-meta").allTextContents())
    expect(meta).toContain("金酒");
  await page.getByRole("button", { name: "去掉基酒：金酒" }).click();
  await page.getByRole("region", { name: "按口味" }).getByRole("button", { name: "清爽" }).click();
  await expect(list.getByRole("heading", { name: /^清爽/ })).toBeVisible();
  await page.getByRole("button", { name: "返回", exact: true }).click();

  await page.getByLabel("搜索配方", { exact: true }).fill("干马天尼");
  await expect(
    list.getByRole("button", { name: "查看干马天尼配方", exact: true }).locator("svg"),
  ).toHaveAttribute("data-glass", "martini");
  await page.getByRole("button", { name: "清空搜索", exact: true }).click();

  const main = page.locator("main");
  await main.evaluate((element) => element.scrollTo({ top: 2400 }));
  const toTop = page.getByRole("button", { name: "回到顶部", exact: true });
  await expect(toTop).toBeVisible();
  await toTop.click();
  await expect.poll(() => main.evaluate((element) => element.scrollTop)).toBe(0);
  await expect(toTop).toHaveCount(0);
});

test("an empty pantry on the home page points to the pantry", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("option", { name: "能调优先" })).toHaveCount(0);
  await page.getByRole("button", { name: /酒柜还是空的/ }).click();
  await expect(page.getByRole("heading", { name: /差一点就能调/ })).toBeVisible();
});

const CATALOG_URL =
  "https://raw.githubusercontent.com/iownmmiku/mixology-notebook/main/catalog/recipes.json";
const MIRROR_URL =
  "https://cdn.jsdelivr.net/gh/iownmmiku/mixology-notebook@main/catalog/recipes.json";
const RELEASE_URL =
  "https://api.github.com/repos/iownmmiku/mixology-notebook/releases/latest";
const cors = { "access-control-allow-origin": "*" };

async function mockUpdates(page: Page) {
  const published = JSON.parse(
    await readFile(new URL("../catalog/recipes.json", import.meta.url), "utf8"),
  );
  const extra = {
    ...published.recipes[0],
    id: "collected-e2e-new",
    name: "测试新酒",
    englishName: "Test Pour",
  };
  await page.route(CATALOG_URL, (route) =>
    route.fulfill({
      headers: cors,
      contentType: "application/json",
      body: JSON.stringify({
        ...published,
        revision: published.revision + 1,
        updatedAt: "2026-12-31",
        recipes: [...published.recipes, extra],
      }),
    }),
  );
  await page.route(RELEASE_URL, (route) =>
    route.fulfill({
      headers: cors,
      contentType: "application/json",
      body: JSON.stringify({
        tag_name: "v9.9.9",
        html_url:
          "https://github.com/iownmmiku/mixology-notebook/releases/tag/v9.9.9",
        assets: [
          {
            name: "mixology-notebook-9.9.9.apk",
            browser_download_url:
              "https://github.com/iownmmiku/mixology-notebook/releases/download/v9.9.9/mixology-notebook-9.9.9.apk",
          },
        ],
      }),
    }),
  );
  return published as { revision: number };
}

test("checking for updates brings in new recipes and points to a newer app", async ({
  page,
}) => {
  const published = await mockUpdates(page);
  // Already checked today, so only the button checks.
  await seed(page, { "mixology-update-check-v1": String(Date.now()) });
  await page.goto("/");
  await navigate(page, "我的手册");
  const panel = page.locator(".update-panel");
  await expect(panel).toContainText(`酒单第 ${published.revision} 版`);
  await panel.getByRole("button", { name: "检查更新" }).click();
  await expect(panel).toContainText(
    `已更新到第 ${published.revision + 1} 版：新增 1 款`,
  );
  await expect(panel).toContainText("发现新版本 9.9.9");
  await expect(
    panel.getByRole("link", { name: "下载安装包" }),
  ).toHaveAttribute("href", /mixology-notebook-9\.9\.9\.apk$/);

  await page.reload();
  await navigate(page, "我的手册");
  await expect(panel).toContainText(
    `酒单第 ${published.revision + 1} 版（2026-12-31）`,
  );
  await navigate(page, "酒单");
  await page.getByLabel("搜索配方", { exact: true }).fill("测试新酒");
  await expect(
    page.getByRole("button", { name: "查看测试新酒配方", exact: true }),
  ).toBeVisible();
});

test("once a day the app checks for updates by itself", async ({ page }) => {
  const published = await mockUpdates(page);
  await page.goto("/");
  const toast = page.getByRole("status").filter({ hasText: "发现新版本 9.9.9" });
  await expect(toast).toContainText(
    `酒单已更新到第 ${published.revision + 1} 版，新增 1 款`,
    { timeout: 10000 },
  );
  await toast.getByRole("button", { name: "查看" }).click();
  const panel = page.locator(".update-panel");
  await expect(panel).toBeInViewport();
  await expect(panel).toContainText("发现新版本 9.9.9");
  await expect(panel).toContainText(`酒单第 ${published.revision + 1} 版`);
  await expect(
    panel.getByRole("link", { name: "下载安装包" }),
  ).toHaveAttribute("href", /mixology-notebook-9\.9\.9\.apk$/);

  // Checked today: the next launch does not ask again.
  let asked = 0;
  page.on("request", (request) => {
    if (request.url() === RELEASE_URL) asked++;
  });
  await page.reload();
  await page.waitForTimeout(4000);
  expect(asked).toBe(0);
});

test("an update check without network says so and leaves the library alone", async ({
  page,
}) => {
  for (const url of [CATALOG_URL, MIRROR_URL])
    await page.route(url, (route) => route.abort("internetdisconnected"));
  await page.route(RELEASE_URL, (route) =>
    route.fulfill({ status: 403, headers: cors, body: "{}" }),
  );
  await page.goto("/");
  await navigate(page, "我的手册");
  const panel = page.locator(".update-panel");
  await panel.getByRole("button", { name: "检查更新" }).click();
  await expect(panel).toContainText("无法获取线上酒单");
  await expect(panel).toContainText("查询太频繁");
  await expect(panel).toContainText("共 331 款");
});

test("shopping combinations stay separate until checked in", async ({page}) => {
  await seed(page, {"mixology-pantry-v1": JSON.stringify(["金酒","青柠汁","糖浆"])});
  await page.goto("/");
  await navigate(page,"我的酒柜");
  await page.getByText("最多买 3 种").click();
  const plan = page.locator(".market details").first();
  await plan.locator("summary").click();
  await expect(plan.locator(".market-drinks button").first()).toBeVisible();
  await plan.getByText("加入购物清单").click();
  await expect(page.locator(".market input[type=checkbox]")).toHaveCount(3);
  await page.reload();
  await navigate(page,"我的酒柜");
  const checks = page.locator(".market input[type=checkbox]");
  await checks.first().check();
  await checks.nth(1).check();
  await page.getByText("已购入柜（2）").click();
  await expect(checks).toHaveCount(1);
  await expect(page.locator(".pantry-chips button")).toHaveCount(5);
});

test("guided steps scale, resume and preserve batch instructions", async ({page}) => {
  await page.goto("/");
  async function open() {
    await page.getByLabel("搜索配方", { exact: true }).fill("迪亚波罗石榴汽水");
    await page.getByLabel("查看迪亚波罗石榴汽水配方").click();
  }
  await open();
  await page.getByLabel("增加份量").click();
  await page.getByLabel("增加份量").click();
  await page.getByText("开始调制").click();
  const step = page.locator(".focus-step h2");
  await expect(step).toContainText("100ml");
  await page.getByText("下一步", {exact:true}).click();
  await expect(step).toContainText("60 ml");
  await page.reload();
  await open();
  await page.getByText("继续调制").click();
  await expect(step).toContainText("60 ml");
  await page.getByText("下一步", {exact:true}).click();
  await expect(step).toContainText("300 ml");
  await page.getByText("完成并记录").click();
  await expect(page.locator(".focus-nav")).toContainText("已记录");
});

test("guided countdown pauses and resets on the next step", async ({page}) => {
  await page.goto("/");
  await page.getByLabel("搜索配方", { exact: true }).fill("曼哈顿");
  await page.getByLabel("查看曼哈顿配方", {exact: true}).click();
  await page.getByText("开始调制").click();
  const timer = page.locator(".focus-step .making-title");
  await expect(timer).toContainText("00:20");
  await page.getByLabel("开始计时").click();
  await expect(timer).not.toContainText("00:20");
  await page.getByLabel("暂停计时").click();
  await page.getByLabel("重置计时").click();
  await expect(timer).toContainText("00:20");
  await page.getByText("下一步", {exact:true}).click();
  await expect(timer).toContainText("00:00");
});

test("opening guided mode without doing a step leaves nothing to resume", async ({ page }) => {
  await page.goto("/");
  async function open() {
    await page.getByLabel("搜索配方", { exact: true }).fill("曼哈顿");
    await page.getByLabel("查看曼哈顿配方", { exact: true }).click();
  }
  await open();
  await page.getByText("开始调制").click();
  await page.getByRole("button", { name: /返回阅读模式/ }).click();
  await page.reload();
  await open();
  await expect(page.locator(".make-button")).toContainText("开始调制");
  await page.getByText("开始调制").click();
  await page.getByText("下一步", { exact: true }).click();
  await page.reload();
  await open();
  await expect(page.locator(".make-button")).toContainText("继续调制");
});

test("online cards exclude a drink named in a warning", async ({ page }) => {
  const endpoint = "https://example.test/v1/chat/completions";
  await seed(page, {
    "mixology-api-settings-v1": JSON.stringify({ endpoint, apiKey: "test-only-key", model: "test-model" }),
  });
  await page.route(endpoint, route => route.fulfill({
    json: { choices: [{ message: { content: "不推荐内格罗尼。可以试试迪亚波罗石榴汽水。" } }] },
  }));
  await page.goto("/");
  await navigate(page, "调酒师");
  await page.getByLabel("给调酒师的消息").fill("只要无酒精");
  await page.getByRole("button", { name: "发送消息" }).click();
  const cards = page.locator(".message.assistant .recipe-row");
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText("迪亚波罗石榴汽水");
});

test("the goddess look applies at once, survives a reload and switches back", async ({ page }) => {
  await page.goto("/");
  await navigate(page, "我的手册");
  const looks = page.getByRole("radiogroup", { name: "手册外观" });
  const html = page.locator("html");
  const paper = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await expect(looks.getByRole("radio", { name: /印刷酒单/ })).toHaveAttribute("aria-checked", "true");
  await looks.getByRole("radio", { name: /酒鬼女神的酒诡/ }).click();
  await expect(html).toHaveAttribute("data-theme", "goddess");
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#140e15");
  expect(await paper()).toBe("rgb(20, 14, 21)");
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "goddess");
  expect(await paper()).toBe("rgb(20, 14, 21)");
  await navigate(page, "我的手册");
  await expect(looks.getByRole("radio", { name: /酒鬼女神的酒诡/ })).toHaveAttribute("aria-checked", "true");
  await looks.getByRole("radio", { name: /印刷酒单/ }).click();
  await expect(html).not.toHaveAttribute("data-theme");
  expect(await paper()).toBe("rgb(239, 229, 207)");
  expect(await page.evaluate(() => localStorage.getItem("mixology-theme-v1"))).toBeNull();
});
