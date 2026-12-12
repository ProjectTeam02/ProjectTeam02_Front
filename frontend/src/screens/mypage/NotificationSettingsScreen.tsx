
import { Platform } from 'react-native';
import { useState } from 'react';

import Screen from '../../components/ui/Screen';
import { Chip, Notice, Row } from '../../components/ui/Primitives';
import { Unconnected } from '../../components/ui/ApiStatus';
import LerenButton from '../../components/common/LerenButton';

import { useAuth } from '../../context/AuthContext';
import { useBackendAction } from '../../hooks/useBackend';
import { notificationDecoder } from '../../services/backend';
import { registerAndroidPushDevice } from '../../services/pushDevice';

export default function NotificationSettingsScreen() {
  const { session } = useAuth();
  const action = useBackendAction();

  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [saved, setSaved] = useState<boolean | null>(null);

  const [registering, setRegistering] = useState(false);
  const [registrationError, setRegistrationError] = useState('');

  const [registration, setRegistration] = useState<{
    notificationPermission: boolean;
    pushTokenRegistered: boolean;
  } | null>(null);

  const choose = (value: boolean) => {
    if (action.busy) return;

    setEnabled(value);
    setSaved(null);
  };

  const save = async () => {
    if (enabled === null) return;

    setSaved(null);

    const result = await action.run(
      '/api/v1/users/me/notifications',
      notificationDecoder,
      'PATCH',
      { learningOn: enabled }
    );

    if (result) {
      setSaved(result.learningOn);
    }
  };

  const registerDevice = async () => {
    if (registering) return;

    if (Platform.OS !== 'android') {
      setRegistrationError('현재 안드로이드 기기만 지원합니다.');
      return;
    }

    if (!session?.accessToken) {
      setRegistrationError('로그인 후 기기를 등록해 주세요.');
      return;
    }

    setRegistering(true);
    setRegistrationError('');
    setRegistration(null);

    try {
      const result = await registerAndroidPushDevice(
        session.accessToken
      );

      setRegistration({
        notificationPermission: result.notificationPermission,
        pushTokenRegistered: result.pushTokenRegistered,
      });
    } catch (error: unknown) {
      setRegistrationError(
        error instanceof Error
          ? error.message
          : '푸시 알림 기기 등록에 실패했습니다.'
      );
    } finally {
      setRegistering(false);
    }
  };

  return (
    <Screen title="학습 알림" back tabs>
      <Notice>
        학습 알림 켜기·끄기 설정을 서버에 저장할 수 있습니다.
        기존 설정값 조회 기능은 아직 연결되지 않았습니다.
      </Notice>

      <Row>
        <Chip
          label="알림 켜기"
          active={enabled === true}
          onPress={() => choose(true)}
        />
        <Chip
          label="알림 끄기"
          active={enabled === false}
          onPress={() => choose(false)}
        />
      </Row>

      <LerenButton
        title="서버에 설정 저장"
        loading={action.busy}
        disabled={action.busy || enabled === null}
        onPress={save}
      />

      {saved !== null && (
        <Notice tone="success">
          학습 알림 {saved ? '켜짐' : '꺼짐'} 설정을
          서버에 저장했습니다.
        </Notice>
      )}

      {!!action.error && (
        <Notice tone="error">
          API 저장 실패: {action.error}
        </Notice>
      )}

      {Platform.OS === 'android' && (
        <>
          <Notice>
            안드로이드 기기에서 아래 버튼을 누르면
            알림 권한을 확인하고 Expo 푸시 토큰을
            백엔드에 등록합니다.
          </Notice>

          <LerenButton
            title="이 기기 푸시 알림 등록"
            loading={registering}
            disabled={registering || !session?.accessToken}
            onPress={registerDevice}
          />

          {registration?.notificationPermission &&
            registration.pushTokenRegistered && (
              <Notice tone="success">
                알림 권한을 확인했고, 푸시 토큰을
                백엔드에 등록했습니다.
              </Notice>
            )}

          {registration &&
            (!registration.notificationPermission ||
              !registration.pushTokenRegistered) && (
              <Notice tone="error">
                기기는 확인했지만 푸시 알림이 활성화되지
                않았습니다. 알림 권한과 토큰 등록 상태를
                확인해 주세요.
              </Notice>
            )}

          {!!registrationError && (
            <Notice tone="error">
              기기 등록 실패: {registrationError}
            </Notice>
          )}
        </>
      )}

      <Unconnected>
        알림 시간 설정과 실제 예약 푸시 수신은
        아직 검증되지 않았습니다.
      </Unconnected>
    </Screen>
  );
}
