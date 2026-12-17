import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { hasProviderReferences, resolveServiceProviders, resolveWidgetProvider } from "./service-providers";

const registry = {
  radarr: { providerOverrides: ["key"] },
  proxmox: { providerOverrides: ["username", "password"] },
  nextcloud: { providerOverrides: ["username", "password", "key"] },
  stocks: {},
};

const logger = { error: vi.fn() };

describe("service provider resolution", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("resolves scalar API keys", () => {
    const widget = { type: "radarr", provider: "media" };

    expect(resolveWidgetProvider(widget, { media: "test-key" }, registry, logger)).toEqual({
      ...widget,
      key: "test-key",
    });
  });

  it("resolves credential objects", () => {
    const widget = { type: "proxmox", provider: "pve" };

    expect(
      resolveWidgetProvider(widget, { pve: { username: "test-user", password: "test-password" } }, registry, logger),
    ).toEqual({
      ...widget,
      username: "test-user",
      password: "test-password",
    });
  });

  it("overrides inline credentials without mutating the input", () => {
    const widget = Object.freeze({
      type: "radarr",
      provider: "media",
      key: "inline-key",
    });

    expect(resolveWidgetProvider(widget, { media: "provider-key" }, registry, logger).key).toBe("provider-key");

    expect(widget.key).toBe("inline-key");
  });

  it("preserves omitted optional credentials", () => {
    const widget = {
      type: "nextcloud",
      provider: "cloud",
      username: "inline-user",
      password: "inline-password",
    };

    expect(resolveWidgetProvider(widget, { cloud: { key: "test-key" } }, registry, logger)).toEqual({
      ...widget,
      key: "test-key",
    });
  });

  it("ignores fields outside the widget credential allowlist", () => {
    const widget = {
      type: "radarr",
      provider: "media",
      url: "http://original",
    };

    expect(
      resolveWidgetProvider(
        widget,
        {
          media: {
            key: "test-key",
            url: "http://unexpected",
            type: "proxmox",
            password: "unexpected",
          },
        },
        registry,
        logger,
      ),
    ).toEqual({ ...widget, key: "test-key" });
  });

  it.each([undefined, null, {}, [], { media: null }, { media: [] }, { media: true }, { media: "" }])(
    "handles invalid providers: %j",
    (providers) => {
      const widget = {
        type: "radarr",
        provider: "media",
        key: "fallback",
      };

      expect(resolveWidgetProvider(widget, providers, registry, logger)).toEqual(widget);

      expect(logger.error).toHaveBeenCalled();
    },
  );

  it("rejects scalar credentials for multi-field widgets", () => {
    const widget = { type: "proxmox", provider: "pve" };

    expect(resolveWidgetProvider(widget, { pve: "invalid" }, registry, logger)).toEqual(widget);

    expect(logger.error).toHaveBeenCalled();
  });

  it("does not overwrite valid credentials with malformed values", () => {
    const widget = {
      type: "proxmox",
      provider: "pve",
      username: "inline-user",
      password: "inline-password",
    };

    expect(resolveWidgetProvider(widget, { pve: { username: null, password: "" } }, registry, logger)).toEqual(widget);
  });

  it("handles unknown widget types safely", () => {
    const widget = { type: "unknown", provider: "media" };

    expect(resolveWidgetProvider(widget, { media: "test-key" }, registry, logger)).toEqual(widget);

    expect(logger.error).toHaveBeenCalled();
  });

  it("does not resolve inherited provider properties", () => {
    const widget = { type: "radarr", provider: "toString" };

    expect(resolveWidgetProvider(widget, {}, registry, logger)).toEqual(widget);

    expect(logger.error).toHaveBeenCalled();
  });

  it("preserves native upstream providers", () => {
    const widget = { type: "stocks", provider: "finnhub" };

    expect(resolveWidgetProvider(widget, { finnhub: "test-key" }, registry, logger)).toBe(widget);

    expect(logger.error).not.toHaveBeenCalled();
  });

  it("preserves widgets without provider references", () => {
    const widget = { type: "radarr", key: "inline-key" };

    expect(resolveWidgetProvider(widget, {}, registry, logger)).toBe(widget);

    expect(logger.error).not.toHaveBeenCalled();
  });

  it("resolves singular and multiple widgets independently", () => {
    const service = {
      widget: { type: "radarr", provider: "media" },
      widgets: [
        { type: "radarr", provider: "media" },
        { type: "proxmox", provider: "pve" },
      ],
    };

    const providers = {
      media: "media-key",
      pve: { username: "test-user", password: "test-password" },
    };

    const result = resolveServiceProviders(service, providers, registry, logger);

    expect(result.widget.key).toBe("media-key");
    expect(result.widgets[0].key).toBe("media-key");
    expect(result.widgets[1].username).toBe("test-user");
    expect(result.widgets[1].password).toBe("test-password");

    expect(service.widget).not.toHaveProperty("key");
    expect(service.widgets[0]).not.toHaveProperty("key");
  });

  it("detects provider references in both widget formats", () => {
    expect(hasProviderReferences({})).toBe(false);
    expect(hasProviderReferences({ widget: { type: "radarr" } })).toBe(false);
    expect(hasProviderReferences({ widget: { provider: "media" } })).toBe(true);
    expect(hasProviderReferences({ widgets: [{ provider: "media" }] })).toBe(true);
  });
});

describe("actual widget registry compatibility", () => {
  let actualRegistry;

  beforeAll(async () => {
    const registryModule = await import("widgets/widgets");
    actualRegistry = registryModule.default;
  }, 120000);

  const expectedOverrides = {
    emby: ["key"],
    homeassistant: ["key"],
    jellyfin: ["key"],
    lidarr: ["key"],
    nextcloud: ["username", "password", "key"],
    nzbget: ["username", "password"],
    ombi: ["key"],
    opnsense: ["username", "password"],
    prowlarr: ["key"],
    proxmox: ["username", "password"],
    radarr: ["key"],
    readarr: ["key"],
    seerr: ["key"],
    sonarr: ["key"],
    truenas: ["username", "password", "key"],
  };

  it.each(Object.entries(expectedOverrides))("preserves provider overrides for %s", async (type, overrides) => {
    expect(actualRegistry[type].providerOverrides).toEqual(overrides);

    const credentials = Object.fromEntries(overrides.map((field) => [field, `synthetic-${field}`]));

    const resolved = resolveWidgetProvider({ type, provider: "test" }, { test: credentials }, actualRegistry, logger);

    expect(resolved).toEqual(expect.objectContaining(credentials));
  });

  it("preserves Jellyseerr and Overseerr aliases", async () => {
    expect(actualRegistry.jellyseerr).toBe(actualRegistry.seerr);
    expect(actualRegistry.overseerr).toBe(actualRegistry.seerr);

    for (const type of ["jellyseerr", "overseerr", "seerr"]) {
      expect(
        resolveWidgetProvider({ type, provider: "requests" }, { requests: "synthetic-key" }, actualRegistry, logger)
          .key,
      ).toBe("synthetic-key");
    }
  });

  it("does not override the native stocks provider", async () => {
    const widget = { type: "stocks", provider: "finnhub" };

    expect(resolveWidgetProvider(widget, { finnhub: "synthetic-key" }, actualRegistry, logger)).toBe(widget);
  });
});
