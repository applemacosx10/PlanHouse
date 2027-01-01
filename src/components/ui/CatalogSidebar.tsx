import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Search } from 'lucide-react';
import { usePlannerStore } from '../../store/usePlannerStore';
import type { CatalogItem, Category } from '../../types/planner';
import { resolveAssetUrl } from '../../utils/assetUrl';

type FilterTab = 'all' | Category;

interface HoveredCardState {
  item: CatalogItem;
  top: number;
  left: number;
}

function getThumbUrl(item: CatalogItem): string {
  const path = item.thumbnailPath ?? `/thumbnails/${item.id}.png`;
  return resolveAssetUrl(path);
}

export function CatalogSidebar() {
  const catalog = usePlannerStore((s) => s.catalog);
  const interactionMode = usePlannerStore((s) => s.interactionMode);
  const focusedZoneId = usePlannerStore((s) => s.focusedZoneId);
  const zones = usePlannerStore((s) => s.room.zones);
  const showCatalog = usePlannerStore((s) => s.showCatalog);
  const toggleShowCatalog = usePlannerStore((s) => s.toggleShowCatalog);
  const addItem = usePlannerStore((s) => s.addItem);

  const isViewMode = interactionMode === 'view';
  const focusedZone = focusedZoneId
    ? zones?.find((z) => z.id === focusedZoneId)
    : undefined;

  const [tab, setTab] = useState<FilterTab>('all');
  const [query, setQuery] = useState('');
  const [failedThumbs, setFailedThumbs] = useState<Record<string, boolean>>({});
  const [hovered, setHovered] = useState<HoveredCardState | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.filter((item) => {
      if (tab !== 'all' && item.category !== tab) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.brand?.toLowerCase().includes(q) ?? false) ||
        (item.modelCode?.toLowerCase().includes(q) ?? false) ||
        (item.description?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [catalog, tab, query]);

  const handleCardEnter = (item: CatalogItem, el: HTMLDivElement) => {
    const rect = el.getBoundingClientRect();
    const maxTop = Math.max(64, window.innerHeight - 230);
    setHovered({
      item,
      top: Math.min(Math.max(64, rect.top - 8), maxTop),
      left: rect.right + 10,
    });
  };

  if (!showCatalog) {
    return (
      <button
        type="button"
        className="edge-toggle-btn left"
        onClick={toggleShowCatalog}
        title="실측 카탈로그 열기"
      >
        <ChevronRight size={15} />
        <span>카탈로그</span>
      </button>
    );
  }

  return (
    <aside className="sidebar left-panel">
      <div className="panel-header">
        <div className="panel-header-left">
          <h2>실측 카탈로그</h2>
          <span className="count-pill">{filtered.length}</span>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={toggleShowCatalog}
          title="카탈로그 접기"
        >
          <ChevronLeft size={14} />
        </button>
      </div>

      {isViewMode ? (
        <div className="spawn-target-hint readonly">
          보기 모드에서는 객체를 추가할 수 없습니다.
        </div>
      ) : (
        <div className="spawn-target-hint">
          추가 시 <strong>현재 보고 있는 화면 중앙</strong>에 배치됩니다.
        </div>
      )}

      <div className="search-box">
        <Search size={14} className="search-icon" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="가구·가전 검색 (예: 피아노, 세라젬)"
        />
      </div>

      <div className="filter-tabs">
        <button
          type="button"
          className={tab === 'all' ? 'active' : ''}
          onClick={() => setTab('all')}
        >
          전체
        </button>
        <button
          type="button"
          className={tab === 'furniture' ? 'active' : ''}
          onClick={() => setTab('furniture')}
        >
          가구
        </button>
        <button
          type="button"
          className={tab === 'appliance' ? 'active' : ''}
          onClick={() => setTab('appliance')}
        >
          가전
        </button>
      </div>

      <div
        className="catalog-list"
        onScroll={() => setHovered(null)}
        onMouseLeave={() => setHovered(null)}
      >
        {filtered.map((item) => {
          const thumbOk = !failedThumbs[item.id];
          return (
            <div
              key={item.id}
              className="catalog-card"
              onMouseEnter={(e) => handleCardEnter(item, e.currentTarget)}
              onMouseLeave={() =>
                setHovered((prev) => (prev?.item.id === item.id ? null : prev))
              }
            >
              <div className="catalog-card-top">
                <div className="catalog-thumb" aria-hidden="true">
                  {thumbOk ? (
                    <img
                      src={getThumbUrl(item)}
                      alt=""
                      className="catalog-thumb-img"
                      loading="lazy"
                      onError={() =>
                        setFailedThumbs((prev) => ({ ...prev, [item.id]: true }))
                      }
                    />
                  ) : (
                    <span
                      className="color-swatch"
                      style={{ backgroundColor: item.color }}
                    />
                  )}
                </div>
                <div className="catalog-card-info">
                  <div className="catalog-card-title" title={item.name}>
                    {item.name}
                  </div>
                  <div className="catalog-card-dims">
                    {item.sizeMm.w} × {item.sizeMm.d} × {item.sizeMm.h} mm
                  </div>
                </div>
                <button
                  type="button"
                  className="add-btn"
                  disabled={isViewMode}
                  onClick={() => addItem(item.id)}
                  title={
                    isViewMode
                      ? '편집 모드에서 추가 가능'
                      : focusedZone?.name
                        ? `${focusedZone.name}에 추가`
                        : '씬에 추가'
                  }
                >
                  <Plus size={15} />
                </button>
              </div>
              {item.expandable ? (
                <div className="catalog-card-meta">
                  펼침 시 {item.sizeMm.d + item.expandable.extendZMm}mm · 보기 모드 클릭 펼침
                </div>
              ) : item.clearanceMm?.front ? (
                <div className="catalog-card-meta">
                  정면 여유 {item.clearanceMm.front}mm
                  {item.clearanceMm.back ? ` · 뒷면 ${item.clearanceMm.back}mm` : ''}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {hovered && (
        <div
          className="catalog-hover-popover"
          style={{ top: hovered.top, left: hovered.left }}
          role="tooltip"
        >
          <div className="catalog-popover-head">
            {!failedThumbs[hovered.item.id] ? (
              <div className="catalog-popover-thumb">
                <img
                  src={getThumbUrl(hovered.item)}
                  alt={hovered.item.name}
                />
              </div>
            ) : null}
            <div className="catalog-popover-titles">
              <div className="catalog-popover-name">{hovered.item.name}</div>
              {(hovered.item.brand || hovered.item.modelCode) && (
                <div className="catalog-popover-code">
                  {hovered.item.brand ? `${hovered.item.brand} · ` : ''}
                  {hovered.item.modelCode ?? ''}
                </div>
              )}
              <div className="catalog-popover-dims">
                {hovered.item.sizeMm.w.toLocaleString('ko-KR')} ×{' '}
                {hovered.item.sizeMm.d.toLocaleString('ko-KR')} ×{' '}
                {hovered.item.sizeMm.h.toLocaleString('ko-KR')} mm
                {hovered.item.expandable
                  ? ` (펼침 ${hovered.item.sizeMm.d + hovered.item.expandable.extendZMm}mm)`
                  : ''}
              </div>
            </div>
          </div>
          {hovered.item.description && (
            <div className="catalog-popover-desc">{hovered.item.description}</div>
          )}
        </div>
      )}

      <div className="sidebar-footer">
        <div className="shortcut-hint">
          <span><kbd>R</kbd> 90° 회전</span>
          <span><kbd>Del</kbd> 삭제</span>
          <span><kbd>←↑→↓</kbd> 미세이동</span>
        </div>
      </div>
    </aside>
  );
}
