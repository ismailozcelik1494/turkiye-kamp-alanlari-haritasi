/* ---------- helper ---------- */
function normalizeTr(s){
  if(!s) return '';
  return s.toString().trim().toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
}

/* ---------- map ---------- */
const map = L.map('map').setView([39.0,35.0],6);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{ attribution:'© OpenStreetMap', maxZoom:18 }).addTo(map);

/* ---------- state ---------- */
let citiesGeojson = null;
let turkeyBounds = null;
let routeControl = null;
const allCamps = [];
const markers = [];

const info = document.getElementById('info');
const cityFilter = document.getElementById('cityFilter');
const searchInput = document.getElementById('searchInput');
const feeFilter = document.getElementById('feeFilter');

/* ---------- yükle: şehir geojson ---------- */
fetch('https://raw.githubusercontent.com/cihadturhan/tr-geojson/master/geo/tr-cities-utf8.json')
  .then(r=>r.json())
  .then(geojson=>{
    citiesGeojson = geojson;
    const turkeyLayer = L.geoJSON(geojson, { style:{ color:'#e74c3c', weight:1.2, fillOpacity:0 } }).addTo(map);
    turkeyBounds = turkeyLayer.getBounds();
    map.fitBounds(turkeyBounds);
    info.textContent = 'Türkiye sınırları yüklendi';

    // dropdown doldur
    const names = geojson.features.map(f=>f.properties && f.properties.name ? f.properties.name : '')
                    .filter(Boolean)
                    .sort((a,b)=> a.localeCompare(b,'tr'));
    names.forEach(n=>{
      const opt = document.createElement('option');
      opt.value = n; opt.textContent = n;
      cityFilter.appendChild(opt);
    });

    // şimdi kampları yükle
    loadCamps();
  })
  .catch(err=>{
    console.error('Şehir geojson yükleme hatası', err);
    info.textContent = 'Şehir geojson yüklenemedi';
  });

/* ---------- helper: nokta Türkiye içinde mi? (şehir poligonlarına bakarak) ---------- */
function isPointInTurkey(lon, lat){
  if(!citiesGeojson || !citiesGeojson.features) return false;
  // Her feature için booleanPointInPolygon testi
  for(const f of citiesGeojson.features){
    try{
      if(turf.booleanPointInPolygon(turf.point([lon, lat]), f)) return true;
    }catch(e){
      // hata olsa atla
    }
  }
  return false;
}

/* ---------- kampları yükle (Overpass) ---------- */
function loadCamps(){
  info.textContent = 'Kamp alanları yükleniyor... (Overpass)';
  const query = `[out:json][timeout:90];
  (
    node["tourism"="camp_site"](35.5,25.5,42.5,45.0);
    way["tourism"="camp_site"](35.5,25.5,42.5,45.0);
    relation["tourism"="camp_site"](35.5,25.5,42.5,45.0);
  );
  out center;`;

  fetch('https://overpass-api.de/api/interpreter', {
    method:'POST',
    headers:{'Content-Type':'application/x-www-form-urlencoded'},
    body:'data=' + encodeURIComponent(query)
  })
  .then(r=>r.json())
  .then(data=>{
    if(!data.elements) data.elements = [];
    allCamps.length = 0;

    data.elements.forEach(el=>{
      const lat = el.lat || (el.center && el.center.lat);
      const lon = el.lon || (el.center && el.center.lon);
      if(!lat || !lon) return;

      // artık poligon testi ile Türkiye içinde mi kontrol et
      if(!isPointInTurkey(lon, lat)) return;

      const tags = el.tags || {};
      let rawProvince = tags['addr:province'] || tags['addr:city'] || tags['is_in:province'] || tags['is_in:city'] || tags['is_in'] || '';
      if(rawProvince) rawProvince = rawProvince.split(',')[0].trim();

      let fee = 'Bilinmiyor';
      if(tags.fee){
        const f = tags.fee.toString().toLowerCase();
        if(['no','false','0'].includes(f)) fee = 'Ücretsiz';
        else if(['yes','true','1'].includes(f)) fee = 'Ücretli';
        else fee = tags.fee;
      }

      allCamps.push({
        id: el.id,
        name: tags.name || 'İsimsiz Kamp',
        lat, lon,
        province: rawProvince,
        province_norm: normalizeTr(rawProvince),
        fee
      });
    });

    info.textContent = allCamps.length + ' kamp (Türkiye içinde) yüklendi';
    showMarkers(allCamps);
  })
  .catch(err=>{
    console.error('Overpass hata', err);
    info.textContent = 'Kamp verisi yüklenemedi';
  });
}

/* ---------- marker gösterimi ---------- */
function clearMarkers(){
  markers.forEach(m=>{ try{ map.removeLayer(m); }catch(e){} });
  markers.length = 0;
}

function showMarkers(camps){
  clearMarkers();
  camps.forEach(c=>{
    const marker = L.marker([c.lat, c.lon], { icon: L.divIcon({ html:'🏕️', className:'', iconSize:[24,24] }) }).addTo(map);
    marker.bindPopup(`
      <b>${camp.name}</b><br>${camp.province || 'İl Bilinmiyor'}<br>💰 ${camp.fee}<br>
      <button onclick="getDirections(${camp.lat}, ${camp.lon})">📍 Yol Tarifi Al</button>
    `);
    marker.on('click', ()=>{
      map.setView([c.lat, c.lon], 13);
      marker.openPopup();
    });
    markers.push(marker);
  });
  info.textContent = camps.length + ' kamp gösteriliyor';
}

/* ---------- filtreleme (şehir için poligon testi) ---------- */
function applyFilters(){
  let filtered = [...allCamps];
  const search = searchInput.value.trim().toLowerCase();
  const city = cityFilter.value.trim();
  const fee = feeFilter.value;

  if(search) filtered = filtered.filter(c => c.name && c.name.toLowerCase().includes(search));
  if(fee) filtered = filtered.filter(c => c.fee === fee);

  if(city){
    // önce geojson'dan tam eşleşen feature'ı bul
    const normCity = normalizeTr(city);
    let cityFeature = null;
    if(citiesGeojson && citiesGeojson.features){
      cityFeature = citiesGeojson.features.find(f => normalizeTr(f.properties && f.properties.name) === normCity);
      if(!cityFeature){
        // gevşek eşleşme: contains / startsWith
        cityFeature = citiesGeojson.features.find(f => {
          const n = normalizeTr(f.properties && f.properties.name);
          return n.includes(normCity) || normCity.includes(n);
        });
      }
    }

    if(cityFeature){
      // şehir poligonunun içinde olanları al
      filtered = filtered.filter(c => {
        try { return turf.booleanPointInPolygon(turf.point([c.lon, c.lat]), cityFeature); } 
        catch(e) { return false; }
      });

      // zoom: kamplar varsa onlara, yoksa şehrin poligonuna
      if(filtered.length > 1){
        const bounds = L.latLngBounds(filtered.map(x => [x.lat, x.lon]));
        map.fitBounds(bounds.pad(0.15));
        showMarkers(filtered);
        return;
      } else if(filtered.length === 1){
        showMarkers(filtered);
        map.setView([filtered[0].lat, filtered[0].lon], 13);
        return;
      } else {
        // o şehirde kamp yok: şehrin poligonuna zoom at
        const layer = L.geoJSON(cityFeature);
        map.fitBounds(layer.getBounds().pad(0.12));
        showMarkers([]); // hiçbirini gösterme
        info.textContent = `${city} için kamp bulunamadı.`;
        return;
      }
    } else {
      // feature bulunamadıysa (nadiren) province tag ile fallback
      filtered = filtered.filter(c => {
        const p = c.province_norm || '';
        if(!p) return false;
        return p === normCity || p.includes(normCity) || normCity.includes(p);
      });

      if(filtered.length === 1){
        showMarkers(filtered);
        map.setView([filtered[0].lat, filtered[0].lon], 13);
        return;
      } else if(filtered.length > 1){
        const bounds = L.latLngBounds(filtered.map(x => [x.lat, x.lon]));
        showMarkers(filtered);
        map.fitBounds(bounds.pad(0.15));
        return;
      } else {
        // fallback olarak Türkiye görünümüne dön
        showMarkers([]);
        if(turkeyBounds) map.fitBounds(turkeyBounds);
        info.textContent = `${city} için kamp bulunamadı (etiket/fallback).`;
        return;
      }
    }
  }

  // city yoksa normal davranış
  showMarkers(filtered);
  if(filtered.length > 1){
    const bounds = L.latLngBounds(filtered.map(c => [c.lat, c.lon]));
    map.fitBounds(bounds.pad(0.15));
  } else if(filtered.length === 1){
    map.setView([filtered[0].lat, filtered[0].lon], 13);
  } else {
    if(turkeyBounds) map.fitBounds(turkeyBounds);
  }
}

/* ---------- haritada seçilen kamp ile konum arasında rota oluşturma ---------- */
function getDirections(destLat, destLon) {
  if (!navigator.geolocation) {
    alert("Tarayıcınız konum özelliğini desteklemiyor.");
    return;
  }

  navigator.geolocation.getCurrentPosition(pos => {
    const userLat = pos.coords.latitude;
    const userLon = pos.coords.longitude;

    // Mevcut rota varsa kaldır
    if (routeControl) map.removeControl(routeControl);

    // Rota çiz
    routeControl = L.Routing.control({
      waypoints: [
        L.latLng(userLat, userLon),
        L.latLng(destLat, destLon)
      ],
      routeWhileDragging: false,
      show: false,
      lineOptions: { addWaypoints: false, styles: [{color: '#1E90FF', weight: 4}] },
      createMarker: () => null // ekstra marker gösterme
    }).addTo(map);

  }, err => {
    alert("Konum alınamadı: " + err.message);
  });
}

/* ---------- eventler ---------- */
cityFilter.addEventListener('change', applyFilters);
feeFilter.addEventListener('change', applyFilters);
searchInput.addEventListener('input', applyFilters);