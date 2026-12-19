import {preparePage} from './resources.js';
import {startGame} from './app.js';

async function main() {
  const originalNews = 'https://classic.tanktrouble.com/?news';
  if (new URLSearchParams(location.search).has('news')) {
    location.replace(originalNews);
    return;
  }
  const asset = name => `https://classic.tanktrouble.com/images/${name}.png`;
  document.querySelector('#menu').innerHTML=`<img src="${asset('menuStartSelect')}" alt=""><a href="?game" aria-current="page" aria-label="Game"><img class="wide" src="${asset('menuGameWideSelect')}" alt="Game"><img class="narrow" src="${asset('menuGameNarrowSelect')}" alt="Game"></a><img src="${asset('menuSelectToDeselect')}" alt=""><a href="${originalNews}" aria-label="News"><img src="${asset('menuNewsDeselect')}" alt="News"></a><img src="${asset('menuEndDeselect')}" alt="">`;
  await preparePage();
  await startGame();
}

main().catch(error => {
  document.querySelector('#loading').textContent = 'Unable to start: ' + error.message;
  console.error(error);
});
