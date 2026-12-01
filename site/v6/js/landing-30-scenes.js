/* Interactions for the film, tested shield frames and interface archive. */
(function () {
  'use strict';
  const page = document.getElementById('gv30');
  if (!page?.dataset.ready || page.dataset.scenesReady) return;
  page.dataset.scenesReady = 'true';

  const film = page.querySelector('.shift-film');
  if (film) {
    const video = film.querySelector('video');
    const posters = [...film.querySelectorAll('.shift-poster')];
    const stills = [...film.querySelectorAll('[data-film-still]')];
    const watch = film.querySelector('[data-watch]');
    const scrollMode = film.querySelector('[data-scrub-scroll]');
    const stopScrub = film.querySelector('[data-stop-scrub]');
    const run = film.querySelector('.film-run');
    const caption = film.querySelector('[data-film-caption]');
    const scrubber = film.querySelector('.film-scrubber');
    const range = scrubber.querySelector('input');
    const status = film.querySelector('.film-status');
    const labels = ['Обходчик записывает показание вручную', 'Камера считывает шкалу на установленном приборе'];
    let seeking = false;
    let mediaFailed = false;
    let scrollFrame = 0;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    scrollMode.hidden = motion.matches;

    function showVideo() {
      mediaFailed = false;
      status.textContent = '';
      const needsSource = !video.hasAttribute('src');
      watch.hidden = true;
      posters.forEach(poster => { poster.hidden = true; });
      video.hidden = false;
      if (needsSource) {
        const mobile = window.matchMedia('(max-width: 700px)').matches;
        video.src = mobile ? film.dataset.filmMobile : film.dataset.filmDesktop;
      } else if (video.error) {
        video.load();
      }
    }

    function seekScroll() {
      if (scrollFrame || !film.classList.contains('is-scrubbing')) return;
      scrollFrame = window.requestAnimationFrame(() => {
        scrollFrame = 0;
        if (!Number.isFinite(video.duration)) return;
        const distance = run.clientHeight - video.parentElement.clientHeight;
        if (distance <= 0) return;
        const progress = Math.max(0, Math.min(1, (12 - run.getBoundingClientRect().top) / distance));
        const time = progress * Math.max(0, video.duration - .04);
        if (Math.abs(video.currentTime - time) > .04) video.currentTime = time;
      });
    }

    function clearScrollMode() {
      film.classList.remove('is-scrubbing');
      window.removeEventListener('scroll', seekScroll);
      window.removeEventListener('resize', seekScroll);
      window.cancelAnimationFrame(scrollFrame);
      scrollFrame = 0;
      stopScrub.hidden = true;
    }

    function frameNote(index) {
      caption.textContent = labels[index];
      stills.forEach((still, i) => still.setAttribute('aria-pressed', String(i === index)));
    }
    function showStill(index) {
      clearScrollMode();
      video.pause();
      video.hidden = true;
      video.controls = false;
      scrubber.hidden = true;
      watch.hidden = false;
      posters.forEach((poster, i) => { poster.hidden = i !== index; });
      frameNote(index);
    }
    function fallback() {
      if (mediaFailed) return;
      mediaFailed = true;
      showStill(0);
      status.textContent = 'Ролик недоступен. Первый и последний кадры открываются кнопками ниже.';
    }
    watch.addEventListener('click', () => {
      showVideo();
      if (video.ended) video.currentTime = 0;
      video.controls = true;
      video.focus({ preventScroll: true });
      video.play().catch(error => {
        if (error.name !== 'AbortError' && !video.hidden) fallback();
      });
      if (Number.isFinite(video.duration)) scrubber.hidden = false;
    });
    scrollMode.addEventListener('click', () => {
      film.classList.add('is-scrubbing');
      video.preload = 'auto';
      showVideo();
      video.pause();
      video.controls = false;
      scrubber.hidden = true;
      stopScrub.hidden = false;
      stopScrub.focus({ preventScroll: true });
      run.scrollIntoView({ block: 'start' });
      window.addEventListener('scroll', seekScroll, { passive: true });
      window.addEventListener('resize', seekScroll, { passive: true });
      seekScroll();
    });
    stopScrub.addEventListener('click', () => {
      showStill(video.currentTime >= video.duration * .7 ? 1 : 0);
      scrollMode.focus();
    });
    motion.addEventListener('change', () => {
      scrollMode.hidden = motion.matches;
      if (motion.matches && !stopScrub.hidden) showStill(0);
    });
    stills.forEach((button, index) => {
      button.addEventListener('click', () => showStill(index));
    });
    video.addEventListener('error', fallback);
    video.addEventListener('loadedmetadata', () => {
      range.max = String(Math.floor(video.duration * 10) / 10);
      scrubber.hidden = video.hidden || film.classList.contains('is-scrubbing');
      seekScroll();
    });
    video.addEventListener('seeked', () => { seeking = false; });
    video.addEventListener('timeupdate', () => {
      if (video.hidden) return;
      if (!seeking) range.value = String(video.currentTime);
      frameNote(video.currentTime >= video.duration * .7 ? 1 : 0);
    });
    range.addEventListener('input', () => {
      if (!Number.isFinite(video.duration)) return;
      video.pause();
      seeking = true;
      video.currentTime = range.valueAsNumber;
    });
    const pauseOffscreen = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) video.pause();
    });
    pauseOffscreen.observe(video.parentElement);
  }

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
