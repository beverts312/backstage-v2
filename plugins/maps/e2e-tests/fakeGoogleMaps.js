// A stand-in for Google's script, with only what plugins/maps-backend/assets/frame.js uses. It
// shows the markers below each other, as there is no map.
(() => {
  class Marker extends HTMLElement {
    constructor({ map, position, title }) {
      super();
      this.position = position;
      this.title = title;
      this.setAttribute('role', 'button');
      this.style.display = 'block';
      this.addEventListener('click', () =>
        this.dispatchEvent(new Event('gmp-click')),
      );
      map.element.append(this);
    }

    set map(map) {
      if (!map) {
        this.remove();
      }
    }
  }
  customElements.define('fake-marker', Marker);

  class Pin extends HTMLElement {
    constructor() {
      super();
      this.textContent = 'Pin';
    }
  }
  customElements.define('fake-pin', Pin);

  class FakeMap {
    constructor(element, { center, zoom }) {
      this.element = element;
      this.listeners = [];
      this.panTo(center);
      this.setZoom(zoom);
    }
    addListener(_name, listener) {
      this.listeners.push(listener);
    }
    /** Like Google's, this is later, and once for several changes. */
    becomeIdle() {
      clearTimeout(this.timeout);
      this.timeout = setTimeout(() => this.listeners.forEach(each => each()));
    }
    getDiv() {
      return this.element;
    }
    getCenter() {
      const { lat, lng } = this.center;
      return { lat: () => lat, lng: () => lng };
    }
    getZoom() {
      return this.zoom;
    }
    setZoom(zoom) {
      this.zoom = zoom;
      this.element.dataset.zoom = zoom;
      this.becomeIdle();
    }
    panTo(center) {
      this.center = center;
      this.becomeIdle();
    }
    setOptions() {}
    fitBounds() {}
  }

  window.google = {
    maps: {
      importLibrary: async () => {},
      Map: FakeMap,
      LatLngBounds: class {
        extend() {}
      },
      event: {
        addListenerOnce: (_map, _name, listener) => setTimeout(listener),
      },
      marker: { AdvancedMarkerElement: Marker, PinElement: Pin },
    },
  };
  window.onMapsLoaded();
})();
