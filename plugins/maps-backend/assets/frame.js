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

  /** How close media assets have to be to share a marker, in pixels. */
  const CLUSTER_RADIUS = 48;
  /** What is still in one marker here can't be told apart by zooming in. */
  const MAX_CLUSTER_ZOOM = 20;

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

  /**
   * Where something is on a map of the whole world, from 0 to 1, as in Google's projection.
   * @param {any} point
   */
  function project({ latitude, longitude }) {
    const sin = Math.sin((latitude * Math.PI) / 180);
    // The projection has no poles.
    const s = Math.min(Math.max(sin, -0.9999), 0.9999);
    return {
      x: longitude / 360 + 0.5,
      y: 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI),
    };
  }

  /**
   * Puts media assets that are close together at a zoom in one cluster. Each is where its first
   * one is, so none cover each other. A grid keeps this fast for thousands.
   * @param {any[]} points
   * @param {number} zoom
   */
  function cluster(points, zoom) {
    // So that one unit is the radius.
    const scale = (256 * 2 ** zoom) / CLUSTER_RADIUS;
    /** @type {Map<string, any[]>} */
    const grid = new Map();
    const clusters = [];
    for (const point of points) {
      const x = point.x * scale;
      const y = point.y * scale;
      const [column, row] = [Math.floor(x), Math.floor(y)];
      let nearest;
      let distance = 1;
      for (let i = column - 1; i <= column + 1; i++) {
        for (let j = row - 1; j <= row + 1; j++) {
          for (const other of grid.get(`${i}:${j}`) ?? []) {
            const d = Math.hypot(other.x - x, other.y - y);
            if (d < distance) {
              nearest = other;
              distance = d;
            }
          }
        }
      }
      if (nearest) {
        nearest.points.push(point);
      } else {
        const made = { x, y, points: [point] };
        clusters.push(made);
        const cell = `${column}:${row}`;
        grid.set(cell, [...(grid.get(cell) ?? []), made]);
      }
    }
    return clusters.map(each => each.points);
  }

  /** @param {any[]} points */
  function openCluster(points) {
    const zoom = Math.floor(shown.map.getZoom());
    for (let next = zoom + 1; next <= MAX_CLUSTER_ZOOM; next++) {
      if (cluster(points, next).length > 1) {
        shown.map.setZoom(next);
        shown.map.panTo({ lat: points[0].latitude, lng: points[0].longitude });
        return;
      }
    }
    send({ type: 'selectMedia', ids: points.map(({ id }) => id) });
  }

  /** @param {any[]} points */
  function createMediaMarker(points) {
    const [{ latitude, longitude }] = points;
    const count = points.reduce((sum, point) => sum + point.count, 0);
    const marker = new google.maps.marker.AdvancedMarkerElement({
      map: shown.map,
      position: { lat: latitude, lng: longitude },
      title: count > 1 ? `${count} media assets` : 'Media asset',
      gmpClickable: true,
      // Over areas, and under the pins of buildings.
      zIndex: ZOOM.address - 1,
    });
    const content = document.createElement('div');
    content.className = 'media';
    content.textContent = count > 1 ? String(count) : '';
    marker.append(content);
    marker.addEventListener('gmp-click', () => openCluster(points));
    return marker;
  }

  /** Shows the media assets in and around what is visible, as there can be thousands. */
  function showMedia() {
    const { map, media } = shown;
    const center = map.getCenter();
    if (!media.points.length && !media.markers.size) {
      return;
    }
    const zoom = Math.floor(map.getZoom());
    if (!media.clusters.has(zoom)) {
      media.clusters.set(zoom, cluster(media.points, zoom));
    }
    const { clientWidth, clientHeight } = map.getDiv();
    const size = 256 * 2 ** map.getZoom();
    const middle = project({
      latitude: center.lat(),
      longitude: center.lng(),
    });
    const visible = new Map();
    for (const points of media.clusters.get(zoom)) {
      const across = Math.abs(points[0].x - middle.x) % 1;
      // The world goes on at its left and right edge. Half a map more on each side is there
      // already when someone moves it.
      if (
        Math.min(across, 1 - across) * size <= clientWidth &&
        Math.abs(points[0].y - middle.y) * size <= clientHeight
      ) {
        visible.set(
          points.map((/** @type {any} */ { id }) => id).join(),
          points,
        );
      }
    }
    for (const [key, { marker }] of media.markers) {
      if (!visible.has(key)) {
        marker.map = null;
        media.markers.delete(key);
      }
    }
    for (const [key, points] of visible) {
      if (!media.markers.has(key)) {
        media.markers.set(key, { marker: createMediaMarker(points), points });
      }
    }
    const selected = new Set(wanted.selectedMedia);
    for (const { marker, points } of media.markers.values()) {
      marker.classList.toggle(
        'selected',
        points.some((/** @type {any} */ { id }) => selected.has(id)),
      );
    }
  }

  /** Shows all markers, but doesn't zoom in further than they are exact. */
  function fit() {
    const { map, markers, media } = shown;
    if (markers.length === 0 && media.points.length === 0) {
      return;
    }
    const bounds = new google.maps.LatLngBounds();
    markers.forEach((/** @type {any} */ each) => bounds.extend(each.position));
    media.points.forEach((/** @type {any} */ { latitude, longitude }) =>
      bounds.extend({ lat: latitude, lng: longitude }),
    );
    const maxZoom = Math.max(
      media.points.length ? ZOOM.address : 0,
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
      shown = {
        map,
        dark: wanted.dark,
        markers: [],
        // The markers by what is in them, and the clusters by zoom.
        media: { points: [], markers: new Map(), clusters: new Map() },
      };
      map.addListener('idle', showMedia);
    }
    const media = wanted.media ?? [];
    const mediaKey = JSON.stringify(media);
    const hasNewMedia = (shown.mediaKey ?? '[]') !== mediaKey;
    if (hasNewMedia) {
      shown.mediaKey = mediaKey;
      shown.media.points = media.map((/** @type {any} */ each) => ({
        ...each,
        ...project(each),
      }));
      shown.media.clusters.clear();
      // What is in them can be the same, with another count.
      shown.media.markers.forEach((/** @type {any} */ { marker }) => {
        marker.map = null;
      });
      shown.media.markers.clear();
    }
    const key = JSON.stringify(wanted.markers);
    const hasNewMarkers = shown.key !== key;
    if (hasNewMarkers) {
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
    }
    if (hasNewMarkers || hasNewMedia) {
      fit();
    }
    showMedia();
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
    const asset = shown.media.points.find(
      (/** @type {any} */ { id }) => id === wanted.selectedMedia?.[0],
    );
    if (asset && wanted.zoomTo && shown.zoomTo !== wanted.zoomTo) {
      shown.map.setZoom(Math.max(shown.map.getZoom(), ZOOM.address));
      shown.map.panTo({ lat: asset.latitude, lng: asset.longitude });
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
