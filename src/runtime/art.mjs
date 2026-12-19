import {matrix, shape} from './shapes.mjs';
import {textShape} from './font.mjs';

const modes = [310, 320, 331];
export const menu = [83.35,82.65,76.1].map((helpHeight,i) => ({
  mode:i+1, helpHeight, normal:`#normal${i+1}_button`
}));

// Render the selected timeline frame without running any movie scripts.
// Keep addressable groups for the existing DOM menu and slider animations.
export function artwork(library, source, id, frame, box, options = {}) {
  const {main, tank, dog, font} = library;
  const defs = [];
  function outline(content) {
    defs.push('<filter id="outline" x="-50%" y="-50%" width="200%" height="200%" color-interpolation-filters="sRGB"><feGaussianBlur in="SourceAlpha" stdDeviation=".75" result="blur"/><feComponentTransfer in="blur" result="edge"><feFuncA type="linear" slope="7"/></feComponentTransfer><feMerge><feMergeNode in="edge"/><feMergeNode in="SourceGraphic"/></feMerge></filter>');
    return `<g filter="url(#outline)">${content}</g>`;
  }
  function define(key, content) {
    defs.push(`<g id="${key}">${content}</g>`);
    return key;
  }
  function draw(movie, symbol, number = 1, tint) {
    if (movie === main && symbol === 66) return draw(tank, 513);
    if (movie === main && symbol === 68) return draw(dog, 29);
    const record = symbol && movie.symbols.get(symbol);
    if (record?.tag === 11) return textShape(record, font);
    if (record && record.tag !== 39) return shape(record, defs, tint);
    const mode = movie === main ? modes.indexOf(symbol) + 1 : 0;
    let result = '', mask;
    for (const item of movie.frames(symbol)[number-1]) {
      const {id:child, name, shadow} = item;
      if (item.opacity === 0 || name === 'lock') continue;
      if (movie === tank && symbol === 513 && !['tracks','turret'].includes(name)) continue;
      if (movie === dog && name === 'eye' && options.blink) continue;
      let transform = matrix(item.matrix), attrs = '', key, color = tint, childFrame = 1;
      if (movie === main) {
        if (symbol === 0) {
          const index = modes.indexOf(child);
          if (index >= 0 && !options.joining) {
            attrs = ` data-menu-mode="${index+1}"`;
            transform = `translate(${142 + 214*index} 280) scale(.8)`;
          } else if (![285,287,337,338].includes(child)) continue;
          if (options.joining && child === 287) attrs = ' opacity=".25"';
        }
        // Exclude invisible hit targets and labels supplied by the HTML controls.
        if ([282,333,353,354].includes(child)) continue;
        if (name === 'fireButton' && options.pressed) childFrame = 13;
        if (name === 'background') color = options.color;
        if (name === 'blinker' && options.off) childFrame = 11;
        if (name === 'slider' || name === 'color' || child === 122) attrs = ` id="${name}"`;
        if (mode && name === 'help') {
          attrs = ` data-menu-help="${mode}"`;
          transform = `translate(0 ${-menu[mode-1].helpHeight})`;
        }
        if (mode && name === 'laika') {
          attrs = ' data-menu-laika="true"';
          transform = 'translate(35.95 201.59) scale(-.7859 .7859)';
        }
        if (mode && name === 'button') {
          attrs = ` data-menu-button="${mode}"`;
          key = define(`normal${mode}_button`,draw(main,child));
          define(`hover${mode}_button`,draw(main,child,2));
        }
      }
      if (movie === tank && options.solo && name === 'background')
        color = symbol === 375 ? '#666666' : '#262626';
      if (movie === dog && symbol === 29 && name) {
        attrs = ` id="${name}"`;
        if (child === 10 || child === 28) {
          for (let i=1; i<=3; i++) {
            define(`laika${child}_${i}_frame`, draw(dog,child,i));
            if (child === 28) define(`laika28_${i}_blink_frame`, artworkHead(i));
          }
          key = `laika${child}_1_frame`;
        }
      }
      if (item.clip) {
        const clip = 'clip' + defs.length;
        const path = draw(movie, child);
        defs.push(`<clipPath id="${clip}" transform="${transform}">${path}</clipPath>`);
        mask = {clip, until: item.clip};
        continue;
      }
      if (shadow) {
        const filter = 'shadow' + defs.length;
        defs.push(`<filter id="${filter}" x="-100%" y="-100%" width="300%" height="300%"><feDropShadow dx="0" dy="${shadow.distance}" stdDeviation="1.414" flood-opacity="${shadow.strength}"/></filter>`);
        attrs += ` filter="url(#${filter})"`;
      }
      if (!key) {
        const content = draw(movie,child,childFrame,color);
        key = define('part' + defs.length, content);
      }
      let use = `<use${attrs} transform="${transform}" xlink:href="#${key}"/>`;
      if (movie === main && child === 66) use = outline(use);
      if (mask && item.depth <= mask.until) use = `<g clip-path="url(#${mask.clip})">${use}</g>`;
      result += use;
    }
    return source === tank && symbol === 513 ? outline(result) : result;
  }

  function artworkHead(number) {
    const head = dog.frames(28)[number-1].find(item => !item.name);
    return shape(dog.symbols.get(head.id), defs);
  }

  const [width,height,x,y] = box;
  const content = draw(source,id,frame);
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}"><g transform="translate(${x} ${y})">${content}</g><defs>${defs.join('')}</defs></svg>`;
}
