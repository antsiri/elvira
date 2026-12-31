# Interfaccia web di Elvira

HTML, CSS e JavaScript senza framework né compilazione. Parla con Python solo da `js/api.js`.

## Avvio (da `water_mk1/`)

```bash
# Solo interfaccia, con dati di esempio
uv run python -m http.server 8000 --bind 127.0.0.1 -d src/water/Server/static

# Con il server Python, quando esiste app.py
PYTHONPATH=src uv run uvicorn water.Server.app:app --reload
```

Poi apri http://127.0.0.1:8000.

## Come si collega

Ogni parte passa a Python da sola quando il suo endpoint risponde: nel JavaScript non c'è niente da cambiare.
La riga sotto il titolo dice da dove arriva ciascuna parte.

| Il server… | La pagina mostra |
|---|---|
| risponde con i campi giusti | i dati veri |
| non ha l'endpoint (404 di FastAPI) o risponde 501 | dati di esempio, con avviso |
| ha le misure ma non la decisione | «da scrivere», mai un consiglio inventato |
| è spento, dà 500 o dimentica un campo | l'errore |

## Endpoint (tutti GET, JSON)

Numeri mancanti: `null`, mai `NaN`. Giorni: `"2026-07-13"`. Errori: `{"detail": "testo"}` con 404 o 422.

**`/api/zones/{zone}/history?days=400`**: lista non vuota, dal giorno più vecchio, zone 0 e 1

`day`, `wp` (MPa), `et_mm`, `rain_mm`, `humidity` (%), `liters`; facoltativo `wp_pred`, la previsione fatta il giorno prima.

**`/api/zones/{zone}/decision?wp_low=-1.4&wp_high=-1.2&day=2026-07-13`**: `day` facoltativo, senza vale l'ultimo

`day`, `status`, `liters`, `wp_no_irrigation`, `wp_expected`, `threshold`, `note`.
`status` è quello di `IrrigationAdvisor`: `no_irrigation`, `irrigate`, `water_balance`, `insufficient`, `insensitive`.

**`/api/simulate?start=2026-05-01&liters=5000&every=7&wp_low=-1.4`**

`{"none": {"points": […]}, "calendar": {"points": […]}}`, con gli stessi giorni nelle due liste.
Ogni punto: `day`, `wp`, `depletion_mm`, `liters`, `below`.

`app.py` deve anche servire questa cartella su `/`, dopo tutti gli endpoint.

## Valvola

`js/valve.js` è finta e vive nel browser: nessun comando raggiunge Solem.
