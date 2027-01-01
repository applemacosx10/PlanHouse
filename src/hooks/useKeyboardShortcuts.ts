import { useEffect } from 'react';
import { usePlannerStore } from '../store/usePlannerStore';

/**
 * 전역 단축키 훅
 * - R / Shift+R: 선택 가구 +90° / -90° 회전
 * - Delete / Backspace: 선택 가구 삭제
 * - Escape: 선택 해제
 * - Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y: 실행 취소 / 다시 실행
 * - 방향키: 스냅 단위(또는 10mm)로 정밀 이동
 */
export function useKeyboardShortcuts() {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const state = usePlannerStore.getState();
      const isCtrlOrMeta = e.ctrlKey || e.metaKey;

      if (e.key === 'Escape') {
        state.selectItem(null);
        state.selectWall(null);
        return;
      }

      // 보기 모드 또는 1인칭 둘러보기 모드에서는 편집 단축키 비활성화
      if (state.interactionMode === 'view' || state.viewMode === 'walk') return;

      if (isCtrlOrMeta && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          state.redo();
        } else {
          state.undo();
        }
        return;
      }

      if (isCtrlOrMeta && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        state.redo();
        return;
      }

      if (!state.selectedUid) return;
      const selected = state.items.find((i) => i.uid === state.selectedUid);
      if (!selected) return;

      if (e.key.toLowerCase() === 'r' && !isCtrlOrMeta) {
        e.preventDefault();
        state.rotateItemBy(selected.uid, e.shiftKey ? -90 : 90);
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        state.removeItem(selected.uid);
        return;
      }

      if (selected.locked) return;

      const step = state.snapUnitMm > 0 ? state.snapUnitMm : 10;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        state.moveItem(selected.uid, selected.xMm - step, selected.zMm, true);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        state.moveItem(selected.uid, selected.xMm + step, selected.zMm, true);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        state.moveItem(selected.uid, selected.xMm, selected.zMm - step, true);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        state.moveItem(selected.uid, selected.xMm, selected.zMm + step, true);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);
}
