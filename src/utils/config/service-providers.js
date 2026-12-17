function isRecord(value) {
  return (
    value !== null &&
    typeof value === "object" &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
  );
}

function isCredential(value) {
  return (typeof value === "string" && value.length > 0) || (typeof value === "number" && Number.isFinite(value));
}

export function resolveWidgetProvider(widget, providers, registry, logger) {
  if (!widget?.provider) return widget;

  const definition = Object.hasOwn(registry, widget.type) ? registry[widget.type] : undefined;

  if (!definition) {
    logger.error("Unknown widget type for provider resolution.");
    return widget;
  }

  const { providerOverrides } = definition;

  // Leave native upstream providers untouched.
  if (!Array.isArray(providerOverrides) || !providerOverrides.length) {
    return widget;
  }

  if (typeof widget.provider !== "string" || !isRecord(providers) || !Object.hasOwn(providers, widget.provider)) {
    logger.error("Missing or invalid service widget provider.");
    return widget;
  }

  const providerValues = providers[widget.provider];

  if (isRecord(providerValues)) {
    const overrides = Object.fromEntries(
      providerOverrides
        .filter((key) => Object.hasOwn(providerValues, key) && isCredential(providerValues[key]))
        .map((key) => [key, providerValues[key]]),
    );

    return { ...widget, ...overrides };
  }

  if (!isCredential(providerValues) || providerOverrides.length !== 1) {
    logger.error("Invalid credential value for service widget provider.");
    return widget;
  }

  return {
    ...widget,
    [providerOverrides[0]]: providerValues,
  };
}

export function hasProviderReferences(service) {
  return Boolean(
    service.widget?.provider || (Array.isArray(service.widgets) && service.widgets.some((widget) => widget?.provider)),
  );
}

export function resolveServiceProviders(service, providers, registry, logger) {
  const resolved = { ...service };

  if (service.widget) {
    resolved.widget = resolveWidgetProvider(service.widget, providers, registry, logger);
  }

  if (Array.isArray(service.widgets)) {
    resolved.widgets = service.widgets.map((widget) => resolveWidgetProvider(widget, providers, registry, logger));
  }

  return resolved;
}
