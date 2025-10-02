const loading = document.getElementById('loading');
const campCount = document.getElementById('campCount');
const searchInput = document.getElementById('searchInput');
const cityFilter = document.getElementById('cityFilter');
const feeFilter = document.getElementById('feeFilter');

const map = L.map('map').setView([39.0, 35.0], 8);

L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© OpenStreetMap contributors',
    maxZoom: 19
}).addTo(map);

const campIcon = L.divIcon({
    className: 'camp-marker',
    html: '🏕️',
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    popupAnchor: [0, -15]
});

let campSites = [];
let allMarkers = [];
let turkeyGeoJSON = null;
let turkeyLayer = null;

const sampleCampSites = [
    { lat: 36.8969, lon: 30.7133, name: "Olympos Kamp Alanı", address: "Olympos, Antalya", city: "Antalya", operator: "Olympos Turizm", fee: "Ücretli", capacity: "200", phone: "+90 242 892 1250" },
    { lat: 40.5882, lon: 29.1175, name: "Ağva Kamp Alanı", address: "Ağva, İstanbul", city: "İstanbul", operator: "Ağva Camping", fee: "Ücretli", capacity: "100", phone: "+90 216 721 7050" },
    { lat: 39.4920, lon: 26.3360, name: "Bozcaada Kamp Alanı", address: "Bozcaada, Çanakkale", city: "Çanakkale", operator: "Bozcaada Belediyesi", fee: "Ücretsiz", capacity: "50", phone: "+90 286 697 8024" },
    { lat: 38.3824, lon: 26.7384, name: "Seferihisar Kamp Alanı", address: "Sığacık, İzmir", city: "İzmir", operator: "Seferihisar Belediyesi", fee: "Ücretsiz", capacity: "80", phone: "+90 232 745 5050" },
    { lat: 36.4469, lon: 28.2242, name: "Ölüdeniz Kamp Alanı", address: "Ölüdeniz, Fethiye", city: "Muğla", operator: "Ölüdeniz Camping", fee: "Ücretli", capacity: "150", phone: "+90 252 617 0048" }
];

function pointInRing(lon, lat, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const xi = ring[i][0], yi = ring[i][1];
        const xj = ring[j][0], yj = ring[j][1];

        const intersect = ((yi > lat) !== (yj > lat)) &&
                          (lon < (xj - xi) * (lat - yi) / (yj - yi) + xi);
        if (intersect) inside = !inside;
    }
    return inside;
}

function isPointInGeoJSON(lat, lon, geojson) {
    if (!geojson) return false;
    let geom = null;

    if (geojson.type === 'FeatureCollection') {
        if (!geojson.features || geojson.features.length === 0) return false;
        geom = geojson.features[0].geometry;
    } else if (geojson.type === 'Feature') {
        geom = geojson.geometry;
    } else {
        geom = geojson;
    }

    if (!geom) return false;

    if (geom.type === 'Polygon') {
        for (const ring of geom.coordinates) {
            if (pointInRing(lon, lat, ring)) return true;
        }
        return false;
    } else if (geom.type === 'MultiPolygon') {
        for (const polygon of geom.coordinates) {
            for (const ring of polygon) {
                if (pointInRing(lon, lat, ring)) return true;
            }
        }
        return false;
    } else {
        return false;
    }
}

function isInTurkey(lat, lon) {
    if (turkeyGeoJSON) {
        return isPointInGeoJSON(lat, lon, turkeyGeoJSON);
    }

    const TURKEY_BOUNDS_FALLBACK = {
        north: 42.5,
        south: 35.0,
        west: 25.0,
        east: 45.0
    };
    return lat >= TURKEY_BOUNDS_FALLBACK.south &&
           lat <= TURKEY_BOUNDS_FALLBACK.north &&
           lon >= TURKEY_BOUNDS_FALLBACK.west &&
           lon <= TURKEY_BOUNDS_FALLBACK.east;
}

const TURKEY_GEOJSON_URL = 'https://raw.githubusercontent.com/johan/world.geo.json/master/countries/TUR.geo.json';

const TURKEY_CITIES = [
    "Adana","Adıyaman","Afyonkarahisar","Ağrı","Amasya","Ankara","Antalya",
    "Artvin","Aydın","Balıkesir","Bilecik","Bingöl","Bitlis","Bolu","Burdur",
    "Bursa","Çanakkale","Çankırı","Çorum","Denizli","Diyarbakır","Edirne",
    "Elazığ","Erzincan","Erzurum","Eskişehir","Gaziantep","Giresun","Gümüşhane",
    "Hakkari","Hatay","Isparta","Mersin","İstanbul","İzmir","Kars","Kastamonu",
    "Kayseri","Kırklareli","Kırşehir","Kocaeli","Konya","Kütahya","Malatya",
    "Manisa","Kahramanmaraş","Mardin","Muğla","Muş","Nevşehir","Niğde","Ordu",
    "Rize","Sakarya","Samsun","Siirt","Sinop","Sivas","Tekirdağ","Tokat","Trabzon",
    "Tunceli","Şanlıurfa","Uşak","Van","Yozgat","Zonguldak","Aksaray","Bayburt",
    "Karaman","Kırıkkale","Batman","Şırnak","Bartın","Ardahan","Iğdır","Yalova",
    "Karabük","Kilis","Osmaniye","Düzce"
];

async function loadTurkeyGeoJSON() {
    try {
        const resp = await fetch(TURKEY_GEOJSON_URL);
        if (!resp.ok) throw new Error('Turkey GeoJSON yüklenemedi: ' + resp.status);
        turkeyGeoJSON = await resp.json();

        if (turkeyLayer) {
            map.removeLayer(turkeyLayer);
            turkeyLayer = null;
        }
        turkeyLayer = L.geoJSON(turkeyGeoJSON, {
            style: { color: "#764ba2", weight: 2, fillOpacity: 0.03 }
        }).addTo(map);

        const bounds = turkeyLayer.getBounds();
        if (bounds.isValid()) {
            map.fitBounds(bounds, { padding: [20, 20] });
            map.setMaxBounds(bounds.pad(0.15));
        }

    } catch (err) {
        console.error('Turkey GeoJSON yüklenirken hata:', err);
    }
}

function clearAllMarkers() {
    allMarkers.forEach(m => map.removeLayer(m));
    allMarkers = [];
    campSites = [];
}

function createMarker(campSite) {
    const marker = L.marker([campSite.lat, campSite.lon], { icon: campIcon }).addTo(map);

    let popupContent = `<div class="popup-header">${campSite.name}</div><div class="popup-body">`;

    if (campSite.address && campSite.address !== 'Adres bilgisi yok') popupContent += `<p><strong>📍 Adres:</strong> ${campSite.address}</p>`;
    if (campSite.city) popupContent += `<p><strong>🏙️ İl:</strong> ${campSite.city}</p>`;
    if (campSite.operator && campSite.operator !== 'Bilgi yok') popupContent += `<p><strong>👤 İşletmeci:</strong> ${campSite.operator}</p>`;
    popupContent += `<p><strong>💰 Ücret:</strong> ${campSite.fee}</p>`;
    if (campSite.capacity && campSite.capacity !== 'Bilgi yok') popupContent += `<p><strong>👥 Kapasite:</strong> ${campSite.capacity}</p>`;
    if (campSite.phone && campSite.phone !== 'Telefon bilgisi yok') popupContent += `<p><strong>📞 Telefon:</strong> ${campSite.phone}</p>`;
    if (campSite.website) popupContent += `<p><strong>🌐 Website:</strong> <a href="${campSite.website}" target="_blank" rel="noopener">Ziyaret Et</a></p>`;
    if (campSite.description) popupContent += `<p><strong>ℹ️ Açıklama:</strong> ${campSite.description}</p>`;

    popupContent += `</div>`;

    marker.bindPopup(popupContent, { maxWidth: 350, className: 'custom-popup' });

    marker.on('click', () => {
        map.setView([campSite.lat, campSite.lon], 14, { animate: true, duration: 0.5 });
    });

    marker.campData = campSite;
    allMarkers.push(marker);
}

function displayCampSites(sites) {
    sites.forEach(campSite => {
        if (!isInTurkey(campSite.lat, campSite.lon)) {
            return;
        }
        campSites.push(campSite);
        createMarker(campSite);
    });

    updateCityFilter();
    campCount.textContent = campSites.length;
    console.log(`Toplam ${campSites.length} kamp alanı gösteriliyor`);
}

function updateCityFilter() {
    if (!cityFilter) return;
    cityFilter.innerHTML = '<option value="">Tüm İller</option>';
    TURKEY_CITIES.forEach(city => {
        const option = document.createElement('option');
        option.value = city;
        option.textContent = city;
        cityFilter.appendChild(option);
    });
}

function applyFilters() {
    const searchTerm = (searchInput && searchInput.value) ? searchInput.value.toLowerCase() : '';
    const selectedCity = cityFilter ? cityFilter.value : '';
    const selectedFee = feeFilter ? feeFilter.value : '';

    let visibleCount = 0;
    let bounds = L.latLngBounds();

    allMarkers.forEach(marker => {
        const data = marker.campData;
        let show = true;

        if (searchTerm && (!data.name || !data.name.toLowerCase().includes(searchTerm))) show = false;
        if (selectedCity && data.city !== selectedCity) show = false;
        if (selectedFee && data.fee !== selectedFee) show = false;

        if (show) {
            marker.addTo(map);
            bounds.extend(marker.getLatLng());
            visibleCount++;
        } else {
            map.removeLayer(marker);
        }
    });

    campCount.textContent = visibleCount;

    // Eğer bir il seçilmiş ve marker varsa zoom yap
    if (selectedCity && bounds.isValid()) {
        map.fitBounds(bounds.pad(0.2));
    } else if (!selectedCity && turkeyLayer) {
        // Filtre kaldırıldığında Türkiye sınırına dön
        map.fitBounds(turkeyLayer.getBounds().pad(0.15));
    }
}

function resetFilters() {
    if (searchInput) searchInput.value = '';
    if (cityFilter) cityFilter.value = '';
    if (feeFilter) feeFilter.value = '';
    applyFilters();
}

async function fetchCampSites() {
    try {
        clearAllMarkers();
        displayCampSites(sampleCampSites);

        const overpassUrl = 'https://overpass.kumi.systems/api/interpreter';
        const query = `
            [out:json][timeout:60];
            (
                node["tourism"="camp_site"](35,25,43,45);
                way["tourism"="camp_site"](35,25,43,45);
                relation["tourism"="camp_site"](35,25,43,45);
            );
            out center;
        `;

        console.log('Overpass sorgusu gönderiliyor...');
        const response = await fetch(overpassUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: 'data=' + encodeURIComponent(query)
        });

        if (!response.ok) throw new Error('API isteği başarısız: ' + response.status);

        const data = await response.json();
        console.log('Overpass yanıtı geldi, eleman sayısı:', data.elements?.length || 0);

        if (data.elements && data.elements.length > 0) {
            const apiCampSites = [];

            data.elements.forEach(element => {
                let lat, lon;
                if (element.type === 'node') {
                    lat = element.lat;
                    lon = element.lon;
                } else if (element.center) {
                    lat = element.center.lat;
                    lon = element.center.lon;
                } else {
                    return;
                }

                if (!lat || !lon) return;

                if (!isInTurkey(lat, lon)) return;

                const tags = element.tags || {};
                let city = tags['addr:city'] || tags['addr:province'] || tags['addr:state'] || tags['is_in:city'] || '';

                apiCampSites.push({
                    lat,
                    lon,
                    name: tags.name || 'İsimsiz Kamp Alanı',
                    address: tags['addr:full'] || tags['addr:street'] || tags['addr:place'] || 'Adres bilgisi yok',
                    city,
                    operator: tags.operator || 'Bilgi yok',
                    website: tags.website || tags['contact:website'] || '',
                    phone: tags.phone || tags['contact:phone'] || 'Telefon bilgisi yok',
                    capacity: tags.capacity || 'Bilgi yok',
                    fee: (tags.fee === 'yes') ? 'Ücretli' : (tags.fee === 'no') ? 'Ücretsiz' : (tags.price || 'Bilgi yok'),
                    description: tags.description || ''
                });
            });

            if (apiCampSites.length > 0) {
                clearAllMarkers();
                displayCampSites(apiCampSites);
            } else {
                console.log('API üzerinde Türkiye içi kamp bulunamadı (veya filtrelendi).');
            }
        } else {
            console.log('API\'den kamp verisi gelmedi, örnek veriler gösteriliyor.');
        }
    } catch (err) {
        console.error('Kamp verisi yüklenirken hata:', err);
    } finally {
        if (loading) loading.classList.add('hidden');
    }
}

if (searchInput) searchInput.addEventListener('input', applyFilters);
if (cityFilter) cityFilter.addEventListener('change', applyFilters);
if (feeFilter) feeFilter.addEventListener('change', applyFilters);

(async function init() {
    if (loading) loading.classList.remove('hidden');
    await loadTurkeyGeoJSON();
    clearAllMarkers();
    displayCampSites(sampleCampSites);
    await fetchCampSites();
})();