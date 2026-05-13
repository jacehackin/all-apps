// 1. Inject the Google Maps API into Nexus if it isn't already there
if (!document.getElementById('google-maps-api')) {
    let script = document.createElement('script');
    script.id = 'google-maps-api';
    script.src = "https://maps.googleapis.com/maps/api/js";
    document.head.appendChild(script);
}

// 2. Remove any existing UI just in case
let existingUI = document.getElementById('geo-guesser-ext');
if (existingUI) existingUI.remove();

// 3. Create the floating UI container
let container = document.createElement('div');
container.id = 'geo-guesser-ext';
container.style.cssText = `
    position: fixed; bottom: 20px; right: 20px; background: #1a1f26; color: white;
    padding: 15px; border-radius: 12px; border: 1px solid #30363d; z-index: 99999;
    width: 300px; box-shadow: 0 10px 30px rgba(0,0,0,0.5); font-family: sans-serif;
`;

container.innerHTML = `
    <div id="geoDragHandle" style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; cursor: grab; padding-bottom: 5px; border-bottom: 1px solid #333;">
        <h3 style="margin: 0; color: #58a6ff; font-size: 16px; pointer-events: none;">📍 Pin Dropper</h3>
        <button id="closeGeo" style="background: none; border: none; color: white; cursor: pointer; font-size: 18px; line-height: 1;">×</button>
    </div>
    <input type="text" id="geoUrl" placeholder="Drop 'Report a problem' link here..." style="width: 100%; padding: 15px 10px; margin-bottom: 10px; box-sizing: border-box; background: #0d1117; color: white; border: 2px dashed #333; border-radius: 6px; text-align: center; transition: all 0.2s;">
    <div style="display: flex; gap: 8px; margin-bottom: 10px;">
        <button id="geoPaste" style="flex: 1; padding: 8px; background: #30363d; color: white; border: none; border-radius: 6px; cursor: pointer;">📋 Paste</button>
        <button id="geoClear" style="flex: 1; padding: 8px; background: #da3633; color: white; border: none; border-radius: 6px; cursor: pointer;">❌ Clear</button>
    </div>
    <button id="geoAction" style="width: 100%; padding: 12px; background: #238636; color: white; border: none; border-radius: 6px; font-weight: bold; cursor: pointer;">🚀 DROP PIN</button>
    <div id="geoStatus" style="margin-top: 10px; font-size: 13px; color: #ffbb33; font-weight: bold; min-height: 18px; text-align: center;"></div>
`;

document.body.appendChild(container);

// --- 1. WINDOW DRAGGING LOGIC (Only works on the top bar) ---
const dragHandle = document.getElementById('geoDragHandle');
let isDraggingWindow = false;
let offsetX = 0, offsetY = 0;

dragHandle.addEventListener('mousedown', (e) => {
    if (e.target.id === 'closeGeo') return; 
    isDraggingWindow = true;
    dragHandle.style.cursor = 'grabbing';
    const rect = container.getBoundingClientRect();
    offsetX = e.clientX - rect.left;
    offsetY = e.clientY - rect.top;
    container.style.bottom = 'auto';
    container.style.right = 'auto';
});

document.addEventListener('mousemove', (e) => {
    if (!isDraggingWindow) return;
    container.style.left = (e.clientX - offsetX) + 'px';
    container.style.top = (e.clientY - offsetY) + 'px';
});

document.addEventListener('mouseup', () => {
    isDraggingWindow = false;
    dragHandle.style.cursor = 'grab';
});


// --- 2. GLOBAL OVERRIDE (Fixes the Red 🚫 Cursor from the iframe) ---
// This tells the browser "Yes, we are allowed to drop things on this page"
window.addEventListener('dragover', (e) => e.preventDefault(), false);
window.addEventListener('drop', (e) => e.preventDefault(), false);


// --- 3. INPUT BOX DROP LOGIC ---
const geoInput = document.getElementById('geoUrl');
const status = document.getElementById('geoStatus');

geoInput.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.stopPropagation(); // Stops conflicts
    e.dataTransfer.dropEffect = 'copy'; 
    geoInput.style.borderColor = '#58a6ff'; 
    geoInput.style.background = 'rgba(88, 166, 255, 0.1)';
});

geoInput.addEventListener('dragleave', (e) => {
    e.preventDefault();
    e.stopPropagation();
    geoInput.style.borderColor = '#333'; 
    geoInput.style.background = '#0d1117';
});

geoInput.addEventListener('drop', (e) => {
    e.preventDefault();
    e.stopPropagation();
    geoInput.style.borderColor = '#333';
    geoInput.style.background = '#0d1117';
    
    // Grab the URL from the dragged link
    const droppedData = e.dataTransfer.getData('URL') || e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text');
    
    if (droppedData) {
        geoInput.value = droppedData;
        status.innerText = "✅ Link dropped!";
    } else {
        status.innerText = "❌ Try highlighting the link first.";
    }
});


// --- 4. BUTTON ACTIONS ---
document.getElementById('closeGeo').onclick = () => container.remove();

document.getElementById('geoClear').onclick = () => {
    geoInput.value = '';
    status.innerText = '';
};

document.getElementById('geoPaste').onclick = async () => {
    try {
        const text = await navigator.clipboard.readText();
        geoInput.value = text;
        status.innerText = "✅ Link pasted!";
    } catch (err) {
        status.innerText = "❌ Clipboard blocked.";
    }
};

document.getElementById('geoAction').onclick = () => {
    const url = geoInput.value;
    
    if (!url.trim()) {
        status.innerText = "⚠️ Paste or drop a link!";
        return;
    }

    const match = url.match(/image_key=([^&]+)/) || url.match(/!1s([^!&]+)/);
    if (!match) {
        status.innerText = "❌ No ID found.";
        return;
    }

    let panoId = decodeURIComponent(match[1]);
    if (panoId.includes('!1s')) panoId = panoId.split('!1s')[1];
    if (panoId.includes('!2s')) panoId = panoId.split('!2s')[1];

    status.innerText = "⏳ Dropping pin...";

    if (typeof google === 'undefined' || !google.maps) {
        status.innerText = "❌ Maps API error.";
        return;
    }

    const sv = new google.maps.StreetViewService();
    sv.getPanorama({ pano: panoId }, (data, reqStatus) => {
        if (reqStatus === "OK") {
            const lat = data.location.latLng.lat();
            const lng = data.location.latLng.lng();
            
            const mapUrl = `https://www.google.com/maps/place/${lat},${lng}/@${lat},${lng},2z`;
            
            if (typeof createNewTab === 'function') {
                createNewTab(mapUrl);
            } else {
                window.open(mapUrl, '_blank');
            }
            status.innerText = "✅ Success!";
        } else {
            status.innerText = "❌ Extraction failed.";
        }
    });
};