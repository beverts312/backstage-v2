// @ts-check
/* global google */
// Runs in the frame with the map, next to Google's script. The frame is sandboxed, so neither can
// reach the app. The app only sends it where the markers are and what they say.
(() => {
  const { dataset, nonce } = /** @type {HTMLScriptElement} */ (
    document.currentScript
  );
  /** How far to zoom in at most, by how exact a marker is. */
  const ZOOM = { address: 15, city: 10, region: 6, country: 4 };

  /** @type {any} What the app wants to be shown. */
  let wanted;
  /** @type {any} The map and its markers, once Google's script is there. */
  let shown;
  let isLoaded = false;

  /** @param {object} message */
  const send = message => window.parent.postMessage(message, '*');

  /** @param {any} marker */
  function createContent({ precision, count }) {
    if (precision === 'address') {
      return new google.maps.marker.PinElement(
        count > 1 ? { glyphText: String(count), glyphColor: 'white' } : {},
      );
    }
    // Areas are round and dashed, so that they don't look like an exact position.
    const area = document.createElement('div');
    area.className = `area ${precision}`;
    area.textContent = count > 1 ? String(count) : '';
    return area;
  }

  /** Shows all markers, but doesn't zoom in further than they are exact. */
  function fit() {
    const { map, markers } = shown;
    if (markers.length === 0) {
      return;
    }
    const bounds = new google.maps.LatLngBounds();
    markers.forEach((/** @type {any} */ each) => bounds.extend(each.position));
    const maxZoom = Math.max(
      ...wanted.markers.map(
        (/** @type {{ precision: keyof ZOOM }} */ each) => ZOOM[each.precision],
      ),
    );
    map.setOptions({ maxZoom });
    map.fitBounds(bounds, 48);
    google.maps.event.addListenerOnce(map, 'idle', () =>
      map.setOptions({ maxZoom: null }),
    );
  }

  function update() {
    if (!isLoaded || !wanted) {
      return;
    }
    if (shown?.dark !== wanted.dark) {
      // Google can't change the colors of a map.
      const element = document.createElement('div');
      element.id = 'map';
      document.getElementById('map')?.replaceWith(element);
      const map = new google.maps.Map(element, {
        center: { lat: 20, lng: 0 },
        zoom: 2,
        mapId: dataset.mapId,
        colorScheme: wanted.dark ? 'DARK' : 'LIGHT',
        clickableIcons: false,
        fullscreenControl: false,
        mapTypeControl: false,
        streetViewControl: false,
      });
      google.maps.event.addListenerOnce(map, 'tilesloaded', () =>
        send({ type: 'drawn' }),
      );
      shown = { map, dark: wanted.dark, markers: [] };
    }
    const key = JSON.stringify(wanted.markers);
    if (shown.key !== key) {
      shown.markers.forEach((/** @type {any} */ each) => {
        each.map = null;
      });
      shown.markers = wanted.markers.map((/** @type {any} */ each) => {
        const marker = new google.maps.marker.AdvancedMarkerElement({
          map: shown.map,
          position: { lat: each.latitude, lng: each.longitude },
          title: each.label,
          gmpClickable: true,
          zIndex: ZOOM[/** @type {keyof ZOOM} */ (each.precision)],
        });
        marker.append(createContent(each));
        marker.addEventListener('gmp-click', () =>
          send({ type: 'select', id: each.id }),
        );
        return marker;
      });
      shown.key = key;
      fit();
    }
    const index = wanted.markers.findIndex(
      (/** @type {any} */ each) => each.id === wanted.selected,
    );
    shown.markers.forEach((/** @type {any} */ marker, /** @type {any} */ i) => {
      marker.classList.toggle('selected', i === index);
    });
    // Only if it was chosen in the list, as the map shouldn't jump when a marker on it is.
    if (index >= 0 && wanted.zoomTo && shown.zoomTo !== wanted.zoomTo) {
      const { precision } = wanted.markers[index];
      const zoom = ZOOM[/** @type {keyof ZOOM} */ (precision)];
      shown.map.setZoom(Math.max(shown.map.getZoom(), zoom));
      shown.map.panTo(shown.markers[index].position);
    }
    shown.zoomTo = wanted.zoomTo;
  }

  window.addEventListener('message', event => {
    if (event.source === window.parent && event.data?.type === 'show') {
      wanted = event.data;
      update();
    }
  });

  const fail = () => send({ type: 'failed' });
  Object.assign(window, {
    // Google calls this if it refuses the key.
    gm_authFailure: fail,
    onMapsLoaded: async () => {
      try {
        await google.maps.importLibrary('maps');
        await google.maps.importLibrary('marker');
        isLoaded = true;
        update();
      } catch {
        fail();
      }
    },
  });

  const script = document.createElement('script');
  const params = new URLSearchParams({
    key: dataset.key ?? '',
    v: 'quarterly',
    loading: 'async',
    callback: 'onMapsLoaded',
    // As the sandbox leaves out the Referer header, which keys can be limited by.
    auth_referrer_policy: 'origin',
  });
  script.src = `https://maps.googleapis.com/maps/api/js?${params}`;
  script.nonce = nonce;
  script.onerror = fail;
  document.head.append(script);

  send({ type: 'listening' });
})();
