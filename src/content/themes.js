(function (global) {
  'use strict';
  const assets = 'chrome://yuewei/content/assets/';
  const neutral = {
    id: 'yuewei', name: '阅微原色', signature: '', subtitle: '论文阅读与讨论',
    accent: '#196553', ink: '#0F2A33', wash: '#34666E',
    aura: '#58A89A', glow: '#D4BE94', bgLight: '#F3F7F6', bgDark: '#12191C',
    art: assets + 'yuewei-cover.svg'
  };
  const hasCharacters = global.YueweiBuild?.characters === true;
  const themes = [neutral];
  if (hasCharacters) {
    for (const [id, name, signature, accent, ink, wash, aura, glow, bgLight, bgDark] of global.YueweiCharacters) {
      themes.push({ id, name, signature, accent, ink, wash,
        aura: aura || accent, glow: glow || wash,
        bgLight: bgLight || '#F7F8FA', bgDark: bgDark || '#15171E',
        subtitle: '论文阅读与讨论', art: assets + 'characters/' + id + '.webp' });
    }
  }
  const list = Object.freeze(themes.map(theme => Object.freeze(theme)));
  const defaultID = hasCharacters ? themes[1].id : neutral.id;
  const byID = new Map(list.map(theme => [theme.id, theme]));
  global.YueweiThemes = Object.freeze({
    list,
    get: id => byID.get(id) || byID.get(defaultID),
    has: id => byID.has(id)
  });
})(this);
