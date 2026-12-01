/* Interactions for the film, tested shield frames and interface archive. */
(function () {
  'use strict';
  const page = document.getElementById('gv30');
  if (!page?.dataset.ready || page.dataset.scenesReady) return;
  page.dataset.scenesReady = 'true';

  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let scrollFrame = 0;
  function scheduleUpdate() {
    if (scrollFrame) return;
    scrollFrame = window.requestAnimationFrame(() => {
      scrollFrame = 0;
      updateRail();
      updateFilm();
    });
  }

  const rail = page.querySelector('.section-rail');
  const railToggle = rail.querySelector('.section-rail-toggle');
  const railLinks = [...rail.querySelectorAll('a')];
  const sections = railLinks.map(link => document.getElementById(link.hash.slice(1)));
  let currentLink = railLinks[0];
  sections.forEach(section => {
    if (!section.hasAttribute('tabindex')) section.tabIndex = -1;
  });
  rail.hidden = false;
  railToggle.addEventListener('click', () => {
    railToggle.setAttribute('aria-expanded', String(railToggle.getAttribute('aria-expanded') === 'false'));
  });
  rail.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || railToggle.getAttribute('aria-expanded') !== 'true') return;
    railToggle.setAttribute('aria-expanded', 'false');
    railToggle.focus();
  });
  for (const link of railLinks) {
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      railToggle.setAttribute('aria-expanded', 'false');
    });
  }

  function updateRail() {
    const marker = window.innerHeight * .3;
    let active = 0;
    for (let index = 1; index < sections.length; index += 1) {
      if (sections[index].getBoundingClientRect().top > marker) break;
      active = index;
    }
    const root = document.scrollingElement;
    if (root.scrollHeight - window.scrollY - root.clientHeight <= 2) active = sections.length - 1;
    if (currentLink === railLinks[active]) return;
    currentLink.removeAttribute('aria-current');
    currentLink = railLinks[active];
    currentLink.setAttribute('aria-current', 'location');
  }

  const film = page.querySelector('.shift-film');
  const run = film.querySelector('.film-run');
  const frame = film.querySelector('.shift-film-frame');
  const video = film.querySelector('video');
  const posters = [...film.querySelectorAll('.shift-poster')];
  const tools = film.querySelector('.scene-switch');
  const stills = [...tools.querySelectorAll('[data-film-still]')];
  const caption = film.querySelector('[data-film-caption]');
  const overlay = film.querySelector('.film-overlay');
  const labels = ['Обходчик записывает показание вручную', 'Камера на поручне считывает показание манометра'];
  let scene = -1;

  function showCaption(index) {
    if (scene === index) return;
    scene = index;
    caption.textContent = labels[index];
    overlay.textContent = index ? 'Стало: камера на поручне читает стрелку вместо обходчика'
      : 'Было: обходчик записывает показание вручную';
    stills.forEach((still, i) => still.setAttribute('aria-pressed', String(i === index)));
  }

  function showStill(index) {
    posters.forEach((poster, i) => { poster.hidden = i !== index; });
    showCaption(index);
  }

  function updateFilm() {
    if (motion.matches) return;
    const distance = run.clientHeight - frame.clientHeight;
    if (distance <= 0) return;
    const progress = Math.max(0, Math.min(1, -run.getBoundingClientRect().top / distance));
    film.style.setProperty('--film-progress', progress);
    film.style.setProperty('--film-after', Math.max(0, Math.min(1, (progress - .5) / .3)));
    showCaption(progress >= .65 ? 1 : 0);

    if (video.hidden || video.readyState < 2 || video.seeking || !Number.isFinite(video.duration)) return;
    const time = progress * Math.max(0, video.duration - .04);
    if (Math.abs(video.currentTime - time) > .035) {
      video.currentTime = time;
    } else {
      film.classList.add('is-decoded');
    }
  }

  const loadNearby = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting || motion.matches) return;
    loadNearby.disconnect();
    if (video.hasAttribute('src')) return;
    const mobile = window.matchMedia('(max-width: 700px)').matches;
    video.preload = 'auto';
    video.src = mobile ? film.dataset.filmMobile : film.dataset.filmDesktop;
    video.hidden = false;
  });

  function configureFilm() {
    film.classList.toggle('is-scrubbing', !motion.matches);
    tools.hidden = !motion.matches;
    if (motion.matches) posters[1].removeAttribute('aria-hidden');
    else posters[1].setAttribute('aria-hidden', 'true');
    if (motion.matches) {
      loadNearby.disconnect();
      film.classList.remove('is-decoded');
      video.hidden = true;
      showStill(0);
    } else {
      posters.forEach(poster => { poster.hidden = false; });
      video.hidden = !video.hasAttribute('src') || Boolean(video.error);
      loadNearby.observe(run);
    }
    scheduleUpdate();
  }

  stills.forEach((button, index) => {
    button.addEventListener('click', () => showStill(index));
  });
  video.addEventListener('loadeddata', scheduleUpdate);
  video.addEventListener('seeked', scheduleUpdate);
  video.addEventListener('error', () => {
    video.hidden = true;
    film.classList.remove('is-decoded');
  });
  motion.addEventListener('change', configureFilm);
  window.addEventListener('scroll', scheduleUpdate, { passive: true });
  window.addEventListener('resize', scheduleUpdate);
  new ResizeObserver(scheduleUpdate).observe(page);
  configureFilm();

  const shield = page.querySelector('#shield');
  if (shield) {
    // Fixture from the last frame in the published tests, separate from the model shift.
    const spots = [
      ['PI-101', 16.4, 25.5, '10,25 МПа'], ['PI-102', 39.7, 29.8, '0,26 МПа'],
      ['PI-103', 65.2, 27, '58,51 кПа'], ['PI-104', 90.8, 25.5, '55,16 °C'],
      ['PI-105', 14.8, 76.5, '2,01 МПа'], ['PI-106', 39.4, 76, '233,50 кПа'],
      ['PI-107', 65.7, 76.5, '200,53 °C'], ['PI-108', 90.8, 77.5, '2,71 МПа'],
    ];
    const readings = { 1: ['0,23%', '82,5%', '1,36%'], 2: ['0,46%', '90,0%', '1,53%'],
      4: ['0,32%', '87,5%', '1,34%'], 8: ['0,36%', '85,4%', '1,08%'], 16: ['0,56%', '47,9%', '1,19%'] };
    const field = shield.querySelector('#shield-count');
    const point = shield.querySelector('#shield-point');
    const image = shield.querySelector('#shield-image');
    const pins = shield.querySelector('.shield-pins');
    const reading = shield.querySelector('#shield-reading');
    const currentPoint = shield.querySelector('.shield-reading');
    const metrics = [...shield.querySelectorAll('[data-shield]')];
    const limit = shield.querySelector('.shield-limit');

    const buttons = spots.map(([code, x, y], i) => {
      point.append(new Option(code, String(i)));
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'shield-pin';
      button.textContent = String(i + 1);
      button.style.setProperty('--pin-x', x + '%');
      button.style.setProperty('--pin-y', y + '%');
      button.setAttribute('aria-label', 'Показание ' + code);
      button.addEventListener('click', () => selectPoint(i));
      pins.append(button);
      return button;
    });
    function selectPoint(i) {
      const [code, , , value] = spots[i];
      point.value = String(i);
      reading.firstElementChild.textContent = code;
      reading.lastElementChild.textContent = value;
      buttons.forEach((button, j) => button.setAttribute('aria-pressed', String(j === i)));
    }
    function showCount() {
      const count = field.value;
      const src = field.selectedOptions[0].dataset.image;
      if (image.getAttribute('src') !== src) {
        image.src = src;
        image.classList.remove('scene-enter');
      }
      image.alt = 'Синтетический щит с разметкой · приборов на кадре: ' + count;
      pins.hidden = currentPoint.hidden = count !== '8';
      for (let i = 0; i < metrics.length; i++) metrics[i].textContent = readings[count][i];
      limit.hidden = count !== '16';
    }
    image.addEventListener('load', () => image.classList.add('scene-enter'));
    field.addEventListener('change', showCount);
    point.addEventListener('change', () => selectPoint(Number(point.value)));
    selectPoint(0);
    showCount();
  }

  const forecast = page.querySelector('#forecast-model');
  const reveal = page.querySelector('[data-reveal-forecast]');
  if (forecast && reveal) {
    reveal.addEventListener('click', () => {
      forecast.hidden = !forecast.hidden;
      reveal.setAttribute('aria-expanded', String(!forecast.hidden));
      reveal.textContent = forecast.hidden ? 'Построить прогноз' : 'Свернуть график';
    });
  }

  const archive = page.querySelector('#archive');
  if (archive) {
    const controls = [...archive.querySelectorAll('[data-edition]')];
    const leaves = [...archive.querySelectorAll('[data-edition-leaf]')];
    const activateImages = panel => {
      for (const image of panel.querySelectorAll('[data-scene-src]:not([src])')) image.src = image.dataset.sceneSrc;
    };
    for (const control of controls) {
      control.addEventListener('click', () => {
        for (const other of controls) other.setAttribute('aria-pressed', String(other === control));
        for (const leaf of leaves) {
          leaf.hidden = leaf.dataset.editionLeaf !== control.dataset.edition;
          if (!leaf.hidden) activateImages(leaf);
        }
      });
    }
    const evidence = archive.querySelector('#dispatch-evidence');
    if (evidence.open) activateImages(evidence);
    evidence.addEventListener('toggle', () => { if (evidence.open) activateImages(evidence); });
  }
})();
