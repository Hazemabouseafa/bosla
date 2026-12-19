const forms = {
  course: ['كورس', 'كورسان', 'كورسات', 'course'],
  path: ['مسار', 'مساران', 'مسارات', 'learning path'],
  diploma: ['دبلومة', 'دبلومتان', 'دبلومات', 'diploma'],
} as const;

export function contentCount(count: number, kind: keyof typeof forms, english: boolean, value = String(count)) {
  const [singular, dual, plural, name] = forms[kind];
  if (english) return value + ' ' + name + (count === 1 ? '' : 's');
  if (count === 1) return singular + (kind === 'diploma' ? ' واحدة' : ' واحد');
  if (count === 2) return dual;
  return value + ' ' + (count % 100 >= 3 && count % 100 <= 10 ? plural : singular);
}

export function planContentLabel(english: boolean, courses = 0, paths = 0, diplomas = 0, format: (n: number) => string = String) {
  return ([['course', courses], ['path', paths], ['diploma', diplomas]] as const)
    .filter(([, count]) => count > 0)
    .map(([kind, count]) => contentCount(count, kind, english, format(count)))
    .join(english ? ', ' : ' و') || (english ? 'No published content yet' : 'لا يوجد محتوى منشور حاليًا');
}
