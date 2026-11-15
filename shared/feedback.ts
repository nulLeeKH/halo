import type { DataStatus, ScreenState } from './types.js';

type Values = Record<string, string | number>;
const messages = {
  connection_retry: ['화면 서비스에 다시 연결하고 있습니다.', 'Reconnecting to the display service.'],
  config_title: ['설정을 확인해 주세요', 'Check your settings'],
  config_hint: ['config.yaml을 수정해 저장하면 자동으로 적용됩니다.', 'Save config.yaml to apply your changes automatically.'],
  config_file: ['설정 파일을 읽을 수 없습니다. config.example.yaml을 config.yaml로 복사해 주세요.', 'Cannot read the settings file. Copy config.example.yaml to config.yaml.'],
  config_yaml: ['YAML 문법을 확인해 주세요. 들여쓰기에는 공백을 사용하고 따옴표를 확인해 주세요.', 'Check the YAML syntax. Use spaces for indentation and check quotation marks.'],
  config_url: ['HTTP(S) 또는 webcal 주소를 입력해 주세요.', 'Enter an HTTP(S) or webcal URL.'],
  config_timezone: ['올바른 IANA 시간대를 입력해 주세요.', 'Enter a valid IANA timezone.'],
  config_ssid: ['Wi-Fi 이름은 제어 문자 없이 32바이트 이내로 입력해 주세요.', 'Enter a Wi-Fi name of at most 32 bytes without control characters.'],
  config_password: ['비밀번호는 비워 두거나 8자 이상·63바이트 이하로 입력해 주세요. 64자리 16진수도 사용할 수 있습니다.', 'Leave the password empty, or use at least 8 characters and at most 63 bytes. You can also use 64 hexadecimal digits.'],
  config_divisor: ['{unit} 간격은 {base}의 약수로 입력해 주세요.', 'The {unit} interval must divide {base} evenly.'],
  config_positive_integer: ['양의 정수를 입력해 주세요.', 'Enter a positive whole number.'],
  config_integer: ['정수를 입력해 주세요.', 'Enter a whole number.'],
  config_unique_names: ['달력마다 서로 다른 이름을 입력해 주세요.', 'Give each calendar a unique name.'],
  config_type: ['올바른 자료형으로 입력해 주세요.', 'Enter a value of the expected type.'],
  config_min: ['{minimum} 이상의 값으로 입력해 주세요.', 'Enter a value of at least {minimum}.'],
  config_max: ['{maximum} 이하의 값으로 입력해 주세요.', 'Enter a value of at most {maximum}.'],
  config_greater: ['{minimum}보다 큰 값으로 입력해 주세요.', 'Enter a value greater than {minimum}.'],
  config_less: ['{maximum}보다 작은 값으로 입력해 주세요.', 'Enter a value less than {maximum}.'],
  config_text_min: ['{minimum}자 이상 입력해 주세요.', 'Enter at least {minimum} characters.'],
  config_text_max: ['{maximum}자 이내로 입력해 주세요.', 'Enter at most {maximum} characters.'],
  config_items_max: ['{maximum}개 이하로 등록해 주세요.', 'Add at most {maximum} items.'],
  config_choices: ['허용된 값 중 하나를 입력해 주세요: {choices}', 'Choose one of the allowed values: {choices}'],
  config_color: ['#8AB4F8처럼 #으로 시작하는 6자리 색상 코드를 입력해 주세요.', 'Enter a six-digit hex color beginning with #, such as #8AB4F8.'],
  config_repository: ['소유자/저장소 형식으로 입력해 주세요. 예: nulLeeKH/halo', 'Use owner/repository format, such as nulLeeKH/halo.'],
  config_country: ['KR처럼 대문자 두 글자의 국가 코드를 입력해 주세요.', 'Enter a two-letter uppercase country code, such as KR.'],
  config_format: ['입력 형식을 확인해 주세요.', 'Check the value format.'],
  weather_waiting: ['날씨 정보를 불러오는 중입니다.', 'Waiting for weather data.'],
  weather_saved: ['날씨: 저장된 정보 표시 중', 'Weather: showing saved data'],
  weather_fetch: ['날씨 정보를 받지 못했습니다. 다시 시도합니다.', 'Could not retrieve weather data. Retrying.'],
  calendar_waiting: ['{name}: 일정을 불러오는 중', '{name}: waiting for calendar data'],
  calendar_saved: ['{name}: 저장된 일정 표시 중', '{name}: showing saved events'],
  calendar_fetch: ['일정을 받지 못했습니다. 다시 시도합니다.', 'Could not retrieve calendar data. Retrying.'],
  calendar_cache: ['저장된 일정을 읽지 못했습니다. 다시 받습니다.', 'Could not read saved events. Downloading them again.'],
  holidays_fetch: ['공휴일 정보를 받지 못해 계산한 공휴일을 보여 줍니다. 다시 시도합니다.', 'Could not download holidays; showing calculated ones. Retrying.'],
  photos_skipped: ['사진 {count}개를 읽지 못해 건너뛰었습니다.', 'Unreadable photos skipped: {count}.'],
  photos_directory: ['사진 폴더를 읽을 수 없습니다. background.directory를 확인해 주세요.', 'Cannot read the photo folder. Check background.directory.'],
} as const;
export type FeedbackCode = keyof typeof messages;
export interface FeedbackIssue { code: FeedbackCode; values?: Values }
export function isFeedbackCode(code: string): code is FeedbackCode { return Object.hasOwn(messages, code); }
export function feedbackText(code: FeedbackCode, locale = 'ko-KR', values: Values = {}): string {
  return messages[code][locale === 'en-US' ? 1 : 0].replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ''));
}
export function issueText(issue: FeedbackIssue, locale = 'ko-KR'): string { return feedbackText(issue.code, locale, issue.values); }
export function failedStatus(previous: DataStatus, code: FeedbackCode): DataStatus {
  return { ...previous, error: feedbackText(code), issue: { code } };
}
export function presentStatus(status: DataStatus, locale: string): DataStatus {
  return { ...status, error: status.issue ? issueText(status.issue, locale) : status.error };
}
export interface ScreenFeedback {
  status: string[];
  blocking: { kind: 'configuration'; title: string; hint: string; errors: ScreenState['errors'] } | { kind: 'connection'; message: string } | null;
}
// Both the footer and blocking view use this model. Do not show duplicate alerts.
export function screenFeedback(state: ScreenState | null, connected: boolean, failed: boolean, locale = 'ko-KR'): ScreenFeedback {
  if (state?.errors.length) return {
    status: [], blocking: { kind: 'configuration', title: feedbackText('config_title', locale), hint: feedbackText('config_hint', locale),
      errors: state.errors.map(error => ({ ...error, message: error.issue ? issueText(error.issue, locale) : error.message })) },
  };
  if (!state) return { status: [], blocking: failed ? { kind: 'connection', message: feedbackText('connection_retry', locale) } : null };
  const status: string[] = [];
  if (!connected) status.push(feedbackText('connection_retry', locale));
  if (state.status.weather.stale) status.push(feedbackText(state.weather ? 'weather_saved' : 'weather_waiting', locale));
  for (const [name, item] of Object.entries(state.status.calendars)) if (item.stale) {
    status.push(feedbackText(item.updatedAt && item.issue?.code !== 'calendar_cache' ? 'calendar_saved' : 'calendar_waiting', locale, { name }));
  }
  const holidays = state.status.holidays;
  if (holidays.error) status.push(holidays.issue ? issueText(holidays.issue, locale) : holidays.error);
  if (state.status.photoIssue) status.push(issueText(state.status.photoIssue, locale));
  else if (state.status.photos) status.push(state.status.photos);
  return { status: [...new Set(status)], blocking: null };
}
