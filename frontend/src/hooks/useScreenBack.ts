/** 화면 안에서 한 단계 돌아가는 동작을 브라우저·기기 뒤로가기와 공유합니다. */
import { useIsFocused, usePreventRemove } from 'expo-router';
import { useEffect, useLayoutEffect, useState } from 'react';

// 확인 창과 본문이 동시에 같은 경로에 있어도 맨 위의 창만 닫습니다.
const sheets = new Set<symbol>();

export function useScreenBack(enabled: boolean, onBack?: () => void, sheet = false) {
  const focused = useIsFocused();
  const [forwarding, setForwarding] = useState(false);
  const active = enabled && focused && !!onBack && !forwarding;
  // repeat로 해제한 이동 방지는 화면 교체를 처리한 뒤에도 같은 화면이 남아 있으면 복구합니다.
  useEffect(() => {
    if (!forwarding) return;
    const frame = requestAnimationFrame(() => setForwarding(false));
    return () => cancelAnimationFrame(frame);
  }, [forwarding]);
  const [id] = useState(() => Symbol('sheet'));
  useLayoutEffect(() => {
    if (!sheet || !active) return;
    sheets.add(id);
    return () => { sheets.delete(id); };
  }, [active, id, sheet]);

  const disablePrevention = usePreventRemove(active, ({ data, repeat }) => {
    // 웹은 방문 기록으로 돌아갈 때 이전 스택을 RESET으로 복구합니다.
    if (sheets.size && Array.from(sheets).at(-1) !== id) return;
    if (['GO_BACK', 'POP', 'RESET'].includes(data.action.type)) onBack?.();
    else {
      setForwarding(true);
      repeat(); // 전투 시작 등 사용자가 명시한 교체·탭 이동은 허용합니다.
    }
  });
  // 탭 이동은 홈 복귀와 목적지 열기가 이어지므로 첫 동작을 재실행 대기 상태에 두지 않습니다.
  return () => {
    if (!active) return;
    setForwarding(true);
    disablePrevention();
  };
}
