import {
  BarChart3,
  BookOpen,
  Bug,
  Check,
  Cpu,
  Database,
  Download,
  FileText,
  FolderGit2,
  Gamepad2,
  Globe,
  Layers,
  Loader2,
  Palette,
  RefreshCw,
  Search,
  Shield,
  Sparkles,
  Store,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { UiStrings } from "../lib/i18n";
import { renderMarkdownToRawHtml, safeSetHTML } from "../lib/sanitize";
import { selectFeaturedStoreSkill } from "../lib/storeCatalog";
import type {
  AppLanguage,
  SkillEntry,
  SkillInstallScope,
  StoreCategory,
  StoreMarketplaceManifest,
  StoreSkillItem,
  XaLLDesktopBridge,
} from "../lib/types";

interface SkillsStoreViewProps {
  t: UiStrings;
  language: AppLanguage;
  bridge: XaLLDesktopBridge;
  installedSkills: SkillEntry[];
  workspaceDir: string;
  registryRepo: string;
  onSkillsChanged: () => Promise<void>;
}

function CategoryIcon({ icon, size = 14 }: { icon?: string; size?: number }) {
  switch (icon) {
    case "layers":
      return <Layers size={size} />;
    case "bug":
      return <Bug size={size} />;
    case "palette":
      return <Palette size={size} />;
    case "database":
      return <Database size={size} />;
    case "cpu":
      return <Cpu size={size} />;
    case "terminal":
      return <Terminal size={size} />;
    case "shield":
      return <Shield size={size} />;
    case "bar-chart":
      return <BarChart3 size={size} />;
    case "gamepad":
      return <Gamepad2 size={size} />;
    case "book-open":
      return <BookOpen size={size} />;
    default:
      return <Store size={size} />;
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function SafeStoreMarkdown({ markdown }: { markdown: string }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    void safeSetHTML(el, renderMarkdownToRawHtml(markdown));
  }, [markdown]);
  return <div ref={ref} className="prose ov-markdown" />;
}

export function SkillsStoreView({
  t,
  language,
  bridge,
  installedSkills,
  workspaceDir,
  registryRepo,
  onSkillsChanged,
}: SkillsStoreViewProps) {
  const urlParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const [manifest, setManifest] = useState<StoreMarketplaceManifest | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState<string>(urlParams.get("storeCat") || "all");
  const [scope, setScope] = useState<SkillInstallScope>("global");

  const [busySkillIds, setBusySkillIds] = useState<Record<string, boolean>>({});
  const [actionError, setActionError] = useState<string | null>(null);

  // Live SKILL.md preview drawer
  const [previewItem, setPreviewItem] = useState<StoreSkillItem | null>(null);
  const [previewMarkdown, setPreviewMarkdown] = useState<string>("");
  const [previewLoading, setPreviewLoading] = useState(false);

  const installedById = useMemo(() => {
    const map = new Map<string, SkillEntry>();
    for (const s of installedSkills) {
      map.set(s.id, s);
    }
    return map;
  }, [installedSkills]);

  const loadCatalog = useCallback(
    async (force = false) => {
      setLoading(true);
      setError(null);
      try {
        const data = await bridge.fetchSkillStore({ force });
        setManifest(data);
        const qPreview = urlParams.get("storePreview");
        if (qPreview) {
          const found = data.skills.find((s) => s.id === qPreview);
          if (found) setPreviewItem(found);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
      }
    },
    [bridge, urlParams],
  );

  useEffect(() => {
    void loadCatalog(false);
  }, [loadCatalog, registryRepo]);

  useEffect(() => {
    if (!previewItem) return;
    let cancelled = false;
    setPreviewLoading(true);
    setPreviewMarkdown("");
    void bridge
      .previewStoreSkill(previewItem.path)
      .then((res) => {
        if (!cancelled) setPreviewMarkdown(res.content);
      })
      .catch((err) => {
        if (!cancelled) {
          setPreviewMarkdown(`Error: ${err instanceof Error ? err.message : String(err)}`);
        }
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [bridge, previewItem]);

  const handleInstall = async (skill: StoreSkillItem) => {
    setActionError(null);
    setBusySkillIds((prev) => ({ ...prev, [skill.id]: true }));
    try {
      const res = await bridge.installStoreSkill({
        skill,
        scope,
        workspaceDir: scope === "repo" ? workspaceDir : undefined,
      });
      if (!res.ok) {
        setActionError(res.error || "Install failed");
      } else {
        await onSkillsChanged();
      }
    } finally {
      setBusySkillIds((prev) => {
        const next = { ...prev };
        delete next[skill.id];
        return next;
      });
    }
  };

  const handleUninstall = async (skillId: string, installedSource?: "global" | "repo") => {
    setActionError(null);
    setBusySkillIds((prev) => ({ ...prev, [skillId]: true }));
    try {
      const targetScope: SkillInstallScope = installedSource || scope;
      const res = await bridge.uninstallStoreSkill({
        skillId,
        scope: targetScope,
        workspaceDir: targetScope === "repo" ? workspaceDir : undefined,
      });
      if (!res.ok) {
        setActionError(res.error || "Uninstall failed");
      } else {
        await onSkillsChanged();
      }
    } finally {
      setBusySkillIds((prev) => {
        const next = { ...prev };
        delete next[skillId];
        return next;
      });
    }
  };

  const categories = manifest?.categories || [];
  const allSkills = manifest?.skills || [];
  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const featuredSkill = useMemo(
    () => selectFeaturedStoreSkill(allSkills),
    [allSkills],
  );

  const countByCategory = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of allSkills) {
      counts.set(s.category, (counts.get(s.category) || 0) + 1);
    }
    return counts;
  }, [allSkills]);

  const installedStoreCount = useMemo(
    () => allSkills.filter((s) => installedById.has(s.id)).length,
    [allSkills, installedById],
  );

  const filteredSkills = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allSkills.filter((s) => {
      if (activeCategory === "installed" && !installedById.has(s.id)) return false;
      if (activeCategory !== "all" && activeCategory !== "installed" && s.category !== activeCategory) {
        return false;
      }
      if (!q) return true;
      const cat = categoryById.get(s.category);
      const catText = cat ? `${cat.name.ru} ${cat.name.en}` : "";
      return (
        s.id.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.tags.some((tg) => tg.toLowerCase().includes(q)) ||
        catText.toLowerCase().includes(q)
      );
    });
  }, [allSkills, activeCategory, search, installedById, categoryById]);

  const showFeaturedBanner =
    Boolean(featuredSkill) &&
    !search.trim() &&
    (activeCategory === "all" || activeCategory === featuredSkill?.category);

  // Group by thematic category when viewing All themes without a search query
  const groupedSections = useMemo<Array<{ cat: StoreCategory; items: StoreSkillItem[] }>>(() => {
    if (activeCategory !== "all" || search.trim()) return [];
    return categories
      .map((cat) => ({
        cat,
        items: filteredSkills.filter((s) => s.category === cat.id && s.id !== featuredSkill?.id),
      }))
      .filter((g) => g.items.length > 0);
  }, [activeCategory, search, categories, filteredSkills, featuredSkill]);

  const renderInstallControls = (skill: StoreSkillItem, compact = false) => {
    const installed = installedById.get(skill.id);
    const isBusy = Boolean(busySkillIds[skill.id]);
    const hasUpdate = Boolean(
      installed && installed.installedVersion && installed.installedVersion !== skill.version,
    );

    if (isBusy) {
      return (
        <button type="button" className="btn-secondary store-action-btn" disabled>
          <Loader2 size={13} className="spin-icon" />
          {t.storeInstalling}
        </button>
      );
    }

    if (installed && !hasUpdate) {
      return (
        <div className="store-installed-group">
          <span className="store-installed-badge" title={t.storeInstalledIn(installed.source)}>
            <Check size={12} />
            {t.storeInstalled}
          </span>
          <button
            type="button"
            className="btn-ghost store-remove-btn"
            onClick={(e) => {
              e.stopPropagation();
              void handleUninstall(skill.id, installed.source);
            }}
            title={t.storeUninstall}
            aria-label={`${t.storeUninstall}: ${skill.id}`}
          >
            <Trash2 size={13} />
          </button>
        </div>
      );
    }

    return (
      <button
        type="button"
        className={hasUpdate ? "btn-secondary store-action-btn" : "btn-primary store-action-btn"}
        onClick={(e) => {
          e.stopPropagation();
          void handleInstall(skill);
        }}
      >
        <Download size={13} />
        {hasUpdate ? t.storeUpdate : compact ? t.storeInstall : t.storeInstall}
      </button>
    );
  };

  const renderSkillCard = (skill: StoreSkillItem) => {
    const cat = categoryById.get(skill.category);
    const isSelected = previewItem?.id === skill.id;
    return (
      <article
        key={skill.id}
        className={`store-card ${isSelected ? "active" : ""}`}
        onClick={() => setPreviewItem(skill)}
      >
        <div className="store-card-top">
          <div className="store-card-title-wrap">
            <span className="store-card-id">{skill.id}</span>
            <span className="store-card-ver">v{skill.version}</span>
          </div>
          {renderInstallControls(skill, true)}
        </div>

        <p className="store-card-desc">{skill.description}</p>

        <div className="store-card-foot">
          <span className="store-card-meta">
            {cat ? (
              <span className="store-cat-mini">
                <CategoryIcon icon={cat.icon} size={11} />
                {cat.name[language]}
              </span>
            ) : null}
            <span className="store-file-meta">
              {t.storeFilesCount(skill.files.length)} · {formatBytes(skill.totalBytes)}
            </span>
          </span>
        </div>
      </article>
    );
  };

  return (
    <section className="view-pane store-view" aria-label={t.storeTitle}>
      {/* Store Top Header */}
      <header className="store-topbar">
        <div className="store-topbar-left">
          <div className="store-title-row">
            <Store size={17} color="var(--accent)" />
            <h1 className="store-heading">{t.storeTitle}</h1>
            {manifest ? (
              <span className="chip store-repo-chip">
                {t.storeSubtitle(manifest.skills.length, manifest.repo)}
              </span>
            ) : null}
          </div>
        </div>

        <div className="store-topbar-right">
          <div className="store-scope-switch" role="group" aria-label="Install target">
            <button
              type="button"
              className={`store-scope-btn ${scope === "global" ? "active" : ""}`}
              onClick={() => setScope("global")}
              title="~/.agents/skills"
            >
              <Globe size={12} />
              {t.storeScopeGlobal}
            </button>
            <button
              type="button"
              className={`store-scope-btn ${scope === "repo" ? "active" : ""}`}
              onClick={() => setScope("repo")}
              disabled={!workspaceDir}
              title={workspaceDir ? `${workspaceDir}/.agents/skills` : ""}
            >
              <FolderGit2 size={12} />
              {t.storeScopeRepo}
            </button>
          </div>

          <div className="store-search-box">
            <Search size={13} />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.storeSearchPlaceholder}
              aria-label={t.storeSearchPlaceholder}
            />
          </div>

          <button
            type="button"
            className="btn-ghost"
            style={{ padding: 7 }}
            onClick={() => void loadCatalog(true)}
            title={t.refresh}
            aria-label={t.refresh}
          >
            <RefreshCw size={14} className={loading ? "spin-icon" : ""} />
          </button>
        </div>
      </header>

      {/* Thematic Categories Filter Bar */}
      {categories.length > 0 ? (
        <nav className="store-cats-bar scroller" aria-label="Skill categories">
          <button
            type="button"
            className={`store-cat-pill ${activeCategory === "all" ? "active" : ""}`}
            onClick={() => setActiveCategory("all")}
          >
            <span>{t.storeAllCategories}</span>
            <span className="store-pill-count">{allSkills.length}</span>
          </button>

          <button
            type="button"
            className={`store-cat-pill ${activeCategory === "installed" ? "active" : ""}`}
            onClick={() => setActiveCategory("installed")}
          >
            <Check size={12} />
            <span>{t.storeInstalledFilter}</span>
            <span className="store-pill-count">{installedStoreCount}</span>
          </button>

          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              className={`store-cat-pill ${activeCategory === cat.id ? "active" : ""}`}
              onClick={() => setActiveCategory(cat.id)}
              title={cat.description[language]}
            >
              <CategoryIcon icon={cat.icon} size={12} />
              <span>{cat.name[language]}</span>
              <span className="store-pill-count">{countByCategory.get(cat.id) || 0}</span>
            </button>
          ))}
        </nav>
      ) : null}

      {actionError ? (
        <div className="store-error-banner">
          <span>{actionError}</span>
          <button type="button" className="btn-ghost" onClick={() => setActionError(null)}>
            <X size={13} />
          </button>
        </div>
      ) : null}

      {/* Main Split: Catalog + Optional Live SKILL.md Preview */}
      <div className="store-split">
        <div className="store-catalog scroller">
          {loading && !manifest ? (
            <div className="store-state-box">
              <Loader2 size={18} className="spin-icon" />
              <span>{t.storeLoading}</span>
            </div>
          ) : error && !manifest ? (
            <div className="store-state-box">
              <strong>{t.storeLoadError}</strong>
              <span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>{error}</span>
              <button type="button" className="btn-secondary" onClick={() => void loadCatalog(true)}>
                <RefreshCw size={13} />
                {t.storeRetry}
              </button>
            </div>
          ) : (
            <div className="store-catalog-inner">
              {/* PINNED TOP SPOTLIGHT: Рекомендованный скилл (skill-router) */}
              {showFeaturedBanner && featuredSkill ? (
                <section className="store-featured-section" aria-label={t.storeFeaturedBadge}>
                  <div className="store-featured-eyebrow">
                    <Sparkles size={13} />
                    <span>{t.storeFeaturedBadge}</span>
                  </div>
                  <div
                    className={`store-featured-card ${previewItem?.id === featuredSkill.id ? "active" : ""}`}
                    onClick={() => setPreviewItem(featuredSkill)}
                  >
                    <div className="store-featured-info">
                      <div className="store-featured-title-row">
                        <span className="store-featured-name">{featuredSkill.id}</span>
                        <span className="chip accent">v{featuredSkill.version}</span>
                        <span className="chip">{t.storeFilesCount(featuredSkill.files.length)}</span>
                      </div>
                      <p className="store-featured-desc">{featuredSkill.description}</p>
                      <div className="store-tag-row">
                        {featuredSkill.tags.map((tg) => (
                          <span key={tg} className="chip">
                            #{tg}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="store-featured-actions">
                      {renderInstallControls(featuredSkill, false)}
                      <button
                        type="button"
                        className="btn-secondary store-action-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPreviewItem(featuredSkill);
                        }}
                      >
                        <FileText size={13} />
                        {t.storePreview}
                      </button>
                    </div>
                  </div>
                </section>
              ) : null}

              {/* Grouped by all 10 Themes when viewing "All" without search */}
              {groupedSections.length > 0 ? (
                groupedSections.map(({ cat, items }) => (
                  <section key={cat.id} className="store-theme-section">
                    <div className="store-theme-head">
                      <div className="store-theme-title">
                        <span className="store-theme-icon">
                          <CategoryIcon icon={cat.icon} size={15} />
                        </span>
                        <div>
                          <h2>{cat.name[language]}</h2>
                          <p>{cat.description[language]}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn-ghost"
                        style={{ fontSize: 12 }}
                        onClick={() => setActiveCategory(cat.id)}
                      >
                        {countByCategory.get(cat.id) || items.length}
                      </button>
                    </div>

                    <div className="store-grid">{items.map(renderSkillCard)}</div>
                  </section>
                ))
              ) : filteredSkills.length === 0 ? (
                <div className="store-state-box">
                  <span>{t.storeEmptyMatch}</span>
                </div>
              ) : (
                <section className="store-theme-section">
                  {activeCategory !== "all" && activeCategory !== "installed" && categoryById.get(activeCategory) ? (
                    <div className="store-theme-head">
                      <div className="store-theme-title">
                        <span className="store-theme-icon">
                          <CategoryIcon icon={categoryById.get(activeCategory)?.icon} size={15} />
                        </span>
                        <div>
                          <h2>{categoryById.get(activeCategory)?.name[language]}</h2>
                          <p>{categoryById.get(activeCategory)?.description[language]}</p>
                        </div>
                      </div>
                    </div>
                  ) : null}
                  <div className="store-grid">
                    {filteredSkills
                      .filter((s) => !(showFeaturedBanner && s.id === featuredSkill?.id))
                      .map(renderSkillCard)}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>

        {/* Right Live SKILL.md Preview Drawer */}
        {previewItem ? (
          <aside className="store-preview-pane" aria-label={previewItem.id}>
            <header className="ov-back-head">
              <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                <FileText size={14} color="var(--accent)" />
                <span className="ov-detail-title" style={{ fontFamily: "var(--font-mono)" }}>
                  {previewItem.id}
                </span>
                <span className="chip">v{previewItem.version}</span>
              </div>
              <button
                type="button"
                className="btn-ghost"
                style={{ padding: 5 }}
                onClick={() => setPreviewItem(null)}
                aria-label={t.close}
              >
                <X size={14} />
              </button>
            </header>

            <div className="store-preview-actions">
              {renderInstallControls(previewItem, false)}
              <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                {t.storeInstalledIn(installedById.get(previewItem.id)?.source || scope)}
              </span>
            </div>

            <div className="store-preview-files">
              <span className="store-preview-files-label">{t.storePreviewFilesTitle}:</span>
              <div className="store-tag-row">
                {previewItem.files.map((f) => (
                  <span key={f.path} className="chip">
                    {f.path} ({formatBytes(f.bytes)})
                  </span>
                ))}
              </div>
            </div>

            <div className="store-preview-scroll scroller">
              {previewLoading ? (
                <div className="store-state-box" style={{ padding: 24 }}>
                  <Loader2 size={16} className="spin-icon" />
                  <span>{t.storePreviewLoading}</span>
                </div>
              ) : (
                <SafeStoreMarkdown markdown={previewMarkdown} />
              )}
            </div>
          </aside>
        ) : null}
      </div>
    </section>
  );
}
