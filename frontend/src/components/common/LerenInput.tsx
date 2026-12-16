/**
 * 로그인·회원가입에서 재사용하는 입력창. label, 안내/오류 문구, 입력 방식과 비활성 표시를 담당합니다.
 */
import React, { useState } from 'react';
import type { TextInputProps } from 'react-native';
import {
  View,
  Pressable,
  Text,
  TextInput,
  StyleSheet,
} from 'react-native';

import {
  COLORS,
  LAYOUT,
  TYPOGRAPHY,
} from '../../constants/theme';
import LerenIcon from './LerenIcon';

// 로그인·회원가입 공통 입력 컴포넌트
export interface LerenInputProps {
  inputRef?: React.Ref<React.ComponentRef<typeof TextInput>>;
  returnKeyType?: TextInputProps['returnKeyType'];
  onSubmitEditing?: TextInputProps['onSubmitEditing'];
  submitBehavior?: TextInputProps['submitBehavior'];
  onKeyPress?: TextInputProps['onKeyPress'];
  multiline?: boolean;
  // 채팅처럼 입력 목적이 명확한 곳에서는 화면 낭독기용 이름만 유지합니다.
  hideLabel?: boolean;
  label?: string;
  value?: string;
  onChangeText?: TextInputProps['onChangeText'];
  placeholder?: string;
  hint?: string;
  error?: string;
  state?: 'default' | 'error';
  secure?: boolean;
  revealPassword?: boolean;
  leadingIcon?: 'Mail' | 'LockKeyhole';
  variant?: 'default' | 'auth';
  keyboardType?: TextInputProps['keyboardType'];
  editable?: boolean;
  autoComplete?: TextInputProps['autoComplete'];
}

export default function LerenInput({
  inputRef, returnKeyType, onSubmitEditing, submitBehavior, onKeyPress, multiline = false,
  label = '이메일',
  hideLabel = false,
  value = '',
  onChangeText,
  placeholder = '입력해 주세요',
  hint = '',
  error = '',
  state = 'default',
  secure = false,
  revealPassword = false,
  leadingIcon,
  variant = 'default',
  keyboardType = 'default',
  editable = true,
  autoComplete,
}: LerenInputProps = {}) {
  const [passwordVisible, setPasswordVisible] = useState(false);
  const isError = state === 'error' || !!error;
  const isAuth = variant === 'auth';
  const canReveal = secure && revealPassword && editable;
  const visiblePassword = canReveal && passwordVisible;
  const message = error || hint;

  return (
    <View style={[styles.container, isAuth && styles.authContainer]}>
      {!!label && !hideLabel && <Text style={[styles.label, isAuth && styles.authLabel]}>{label}</Text>}

      <View style={styles.inputRow}>
        {/* 단일 입력은 운영체제의 다음·완료와 웹 Enter를 같은 제출 동작으로 연결합니다. */}
        <TextInput
          ref={inputRef}
          returnKeyType={returnKeyType}
          submitBehavior={submitBehavior}
          onSubmitEditing={onSubmitEditing}
          onKeyPress={onKeyPress}
          multiline={multiline}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={isAuth && !leadingIcon ? '#4C5F7D' : COLORS.muted}
          secureTextEntry={secure && !visiblePassword}
          keyboardType={keyboardType}
          autoComplete={autoComplete}
          editable={editable}
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={label || placeholder}
          accessibilityHint={isAuth && message ? message : undefined}
          accessibilityState={{ disabled: !editable }}
          style={[
            styles.input,
            multiline && styles.messageInput,
            isAuth && styles.authInput,
            leadingIcon && styles.inputWithIcon,
            canReveal && styles.inputWithToggle,
            isError && styles.errorInput,
            !editable && !isAuth && styles.disabledInput,
          ]}
        />
        {leadingIcon && <View style={styles.leadingIcon} pointerEvents="none" aria-hidden>
          <LerenIcon name={leadingIcon} size={19} color={COLORS.muted} strokeWidth={1.55} />
        </View>}
        {canReveal && (
          <Pressable accessibilityRole="button"
            accessibilityLabel={`${label || '비밀번호'} ${visiblePassword ? '숨기기' : '보기'}`}
            onPress={() => setPasswordVisible(visible => !visible)} style={styles.visibilityButton}>
            <LerenIcon name={leadingIcon ? (visiblePassword ? 'Eye' : 'EyeOff') : (visiblePassword ? 'EyeOff' : 'Eye')}
              size={leadingIcon ? 20 : 22} color={leadingIcon ? COLORS.muted : '#4C5F7D'} />
          </Pressable>
        )}
      </View>

      {/* 필드 오류가 있을 때는 안내 문구 대신 해당 입력을 수정할 방법을 표시합니다. */}
      {!!message && (
        <Text style={[styles.hint, isAuth && styles.authHint, isError && styles.errorHint, isAuth && isError && styles.authErrorHint]}
          accessibilityLiveRegion={isError ? 'polite' : 'none'}>
          {message}
        </Text>
      )}
    </View>
  );
}

// 공통 입력창 스타일
// 이 화면/컴포넌트의 배치·색상·크기 정의. 최종 UI는 디자인 기준과 기기에서 확인합니다.
const styles = StyleSheet.create({
  container: {
    width: '100%',
    gap: 6,
  },

  authContainer: { gap: 4 },
  inputRow: { width: '100%', justifyContent: 'center' },
  authLabel: { ...TYPOGRAPHY.label, fontSize: 14, lineHeight: 20, color: COLORS.ink },
  label: {
    ...TYPOGRAPHY.small,
    color: COLORS.muted,
  },

  input: {
    width: '100%',
    minHeight: LAYOUT.inputHeight,
    paddingVertical: 12,
    textAlignVertical: 'center',
    paddingHorizontal: LAYOUT.pad,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: LAYOUT.buttonRadius,
    backgroundColor: COLORS.surface,
    ...TYPOGRAPHY.body,
    color: COLORS.ink,
  },

  // 긴 질문은 세 줄까지 펼친 후 입력창 내부에서 스크롤합니다.
  messageInput: { maxHeight: TYPOGRAPHY.body.lineHeight * 3 + 26, textAlignVertical: 'top' },
  authInput: {
    fontSize: 15, lineHeight: 22,
  },
  inputWithIcon: { minHeight: 52, paddingLeft: 46, fontSize: 14, lineHeight: 20 },
  leadingIcon: { position: 'absolute', left: 16 },
  inputWithToggle: { paddingRight: 52 },
  // 입력창 안에서 44pt 영역으로 표시 상태만 바꾸고, 입력값은 그대로 둡니다.
  visibilityButton: {
    position: 'absolute', right: 4, width: 44, height: 44,
    justifyContent: 'center', alignItems: 'center',
  },

  // 입력 오류 발생 시 테두리 변경
  errorInput: {
    borderColor: COLORS.danger,
  },

  // 처리 중 입력 비활성화
  disabledInput: {
    backgroundColor: COLORS.disabled,
  },

  hint: {
    ...TYPOGRAPHY.small,
    color: COLORS.muted,
  },

  authHint: { ...TYPOGRAPHY.micro, color: '#4C5F7D', fontWeight: '400' },
  authErrorHint: { color: '#9C3047' },
  errorHint: {
    color: COLORS.danger,
  },
});
