/**
 * ============================================================================
 * Goa Atlas - Layer Inspection Handlers
 * ============================================================================
 *
 * Custom functions that run when users click on map features in Goa layers.
 * These add extra information to the inspector panel.
 *
 * See layer-handlers.template.js for more examples and documentation.
 * ============================================================================
 */

/**
 * ============================================================================
 * Data-mapping functions for `type: "js"` layers.
 *
 * Each key matches a layer's `id` (or its `dataFunction` override) and
 * receives { url, config, layerId }. It must gather/transform the response
 * from `url` into a GeoJSON FeatureCollection.
 * ============================================================================
 */
import { externalDataCard, externalDataLoading } from '../js/external-data-card.js';

export const dataFunctions = {

    /**
     * AQI Online device readings
     * Fetches devices from the paginated https://backend.aqionline.in/api/devices
     * endpoint and converts each device's latest realtime readings into a
     * GeoJSON point feature.
     *
     * Used for: Air Quality layer (id: "aqi")
     */
    aqi: async ({ url }) => {
        const MAX_PAGES = 10;
        const requestUrl = new URL(url);
        const limit = Number(requestUrl.searchParams.get('limit')) || 50;

        const features = [];
        const seenIds = new Set();

        for (let page = 1; page <= MAX_PAGES; page++) {
            requestUrl.searchParams.set('page', page);
            requestUrl.searchParams.set('limit', limit);

            const response = await fetch(requestUrl.toString());
            if (!response.ok) {
                console.warn(`[AQI] Page ${page} request failed with status ${response.status}`);
                break;
            }

            const { data = [] } = await response.json();
            if (data.length === 0) break;

            for (const device of data) {
                if (typeof device.latitude !== 'number' || typeof device.longitude !== 'number') continue;
                if (seenIds.has(device._id)) continue;
                seenIds.add(device._id);

                const readings = {};
                (device.realtime || []).forEach(({ _field, _value, unit }) => {
                    readings[_field] = _value;
                    if (unit) readings[`${_field}_unit`] = unit;
                });

                features.push({
                    type: 'Feature',
                    id: device._id,
                    geometry: {
                        type: 'Point',
                        coordinates: [device.longitude, device.latitude]
                    },
                    properties: {
                        device_id: device.device_id,
                        online: device.online,
                        ...readings
                    }
                });
            }

            // Last page reached
            if (data.length < limit) break;
        }

        return { type: 'FeatureCollection', features };
    }

};

// OneMap Goa's layer list (`l`): only the DSLR cadastral layer is on, a trailing %21 (!) keeps the rest off
const ONEMAP_GOA_LAYERS = 'gp_police_station_a9c73118_2035_466c_9f5d_8888580816a0%21%2Cdma_garbage_treatment_plant_fc46bf4b_245c_4856_be7b_568b46a117c4%21%2Cdma_mrf_faciltiy_polygon_93c1ae1a_ea42_46c5_bbec_ed589e08d8c0%21%2Cdma_bio_methanation_plant_polygon_bdeb7c4d_17ec_4d9f_9e4a_3bf702905e1a%21%2Cdma_weighing_bridge_54e8be7c_e105_4098_a5fa_fb939eeba75e%21%2Cdma_mrf_faciltiy_95b4b5a3_a2ce_481b_9711_7f049ca1e244%21%2Cdma_incinerator_2d57ae07_9b3e_4168_ac8b_7f2187d5681a%21%2Cdma_ccp_biodigester_84960e2a_0ddf_465a_9bca_9bb35c4abcb4%21%2Cdma_bio_methanation_plant__f0edd163_cf6b_4084_9122_893ebc83d4fe%21%2Cdma_waste_management_sities_fa8b2c94_d4cd_4533_9c7e_8cf0d3b30b87%21%2Cdma_windrows_composting_shed_30ef18af_c8a7_45a9_befb_0b6c555bd263%21%2Cdgm_leases_f7677297_2e19_4d40_850f_0835388ecf18%21%2Cdgm_lease_names_fdb18573_adc9_4a60_9f1e_6c22c04d7871%21%2Cgdms_landslide_vulnerable_ced97822_2753_4958_9edc_7f221a6b52c9%21%2Cgdm_flooding_areas_1be469a8_af9d_46cf_953e_49256db7fe1d%21%2Cgsidc_sewerage_line_bddff132_f998_4be1_be43_b0fb71520499%21%2Cgsidc_sewerage_manhole_0654846e_5144_4d1f_977e_58d9c2c9a724%21%2Cged_division_boundary_04fe437b_405f_45fa_8357_02f0d564bdd4%21%2Cged_substation_4c686ea3_95a6_43e8_b136_e338a3a47e79%21%2Cged_rmu_2f2632f4_6ced_4eae_8ff8_6c2254697f13%21%2Cged_lv_wire_ca1f9541_7be0_4230_a760_a3b66507fc06%21%2Cged_lv_cable_9b8d0330_64e5_4bbf_bdb5_4927b39b2ef2%21%2Cged_hv_wire_a60bb861_6972_4f27_86a4_21492b59ede2%21%2Cged_hv_cable_54dae74c_08af_44f0_af49_ec3b5fcab581%21%2Cged_ehv_wire_68331f46_1c8f_4f85_99b0_151656c3b0c8%21%2Cged_ehv_cable_04580bfe_0d1c_4422_bec6_4093984ffa6d%21%2Cged_transformer_a967dbae_dbc2_487f_9fff_14865a65d8d6%21%2Cged_solar_generation_bbeed839_8737_421d_b5bc_277357dcd727%21%2Cged_towers_3c2b9c53_8aa0_4538_b969_731b66b98189%21%2Cged_protective_equipment_fa242976_c97c_4006_aeb1_8c32669f3477%21%2Cged_pole_240bac2f_8d3b_4989_bc0b_b34d9d78e018%21%2Cged_govt_connection__b89e0eff_2812_425e_aa29_4039e1489126%21%2Cged_cabinet_e3e83e28_cff8_4acc_855e_5572b21a8302%21%2Cgbbn_24F_150a4ba3_5e6e_4490_87cd_9a67a51f9a95%21%2Cgbbn_6F_7d67c332_14a0_433b_9036_d3edb7acfe1f%21%2Cgbbn_48F_87fa8495_0a7b_4a37_9154_5d749eb826e6%21%2Cgbbn_vgp_ce657914_2bc0_437a_b558_d614529d0d70%21%2Cgbbn_vgp1_da280706_4a39_4581_98f6_76a4a8258ee2%21%2Cgbbn_olt_afb08f2e_83de_4493_a04a_4eeee53cdabb%21%2Cgwrd_reservoirs_806646ae_e1d3_4b00_9afb_0659fea342cf%21%2Cgwrd_jackwell_casarwali_ad327886_70e4_4b98_bf5e_41da1e9240d0%21%2Cgwrd_pump_house_49ad2817_feb7_4bd4_beaa_2b8908823881%21%2Cgwrd_pumping_sub_station_219578a4_9fba_4c21_bfdf_6793c0e2ec9e%21%2Cgwrd_floodplains_0178162a_bedc_4875_bc74_c2eeba2a040b%21%2Cgwrd_floodembankments_6de30dc4_675b_4ef9_b204_cf2352c1fe9b%21%2Cgpwd_waterline_ffe24b0d_7e83_43e7_8d7f_e5bd2a0d49da%21%2Cgwrd_pipeline_82478411_6595_487b_b524_abb8931946a6%21%2Cgwrd_canal_c36fddaf_564b_43c5_ba74_86e46ca22995%21%2Cgwrd_end_of_pipeline_5518b446_8ff1_4d17_a28f_344dfa3e7901%21%2Cgwrd_tapping_point_401aac7c_77a1_47e2_8470_71a4880294a7%21%2Cgwrd_rain_guages___flood_monitors_ae6547a5_6eca_4932_a1c8_f80c8e04551b%21%2Cgsa_goa_sports_complex_3e450e4c_9a69_4cf7_94ac_2c9082e5388a%21%2Cgie_verna_industrial_estate_81926f17_e182_42a7_9614_0160bf19fa34%21%2Cgie_quittol_industrial_estate_5d5aadba_071c_432d_b424_6c3644c29338%21%2Cgie_latambarcem_industrail_estate_919dd4d4_d8ae_44cc_aff0_bd27fbe1e0a3%21%2Cgcsca_fps_godowns_a3b498e8_fda8_4249_b17b_8c0acbb444d7%21%2Cgcsca_fps_shops_debfb1ee_0fb9_4cfe_95a7_8d9880d22deb%21%2Cgargi_seed_farm_519a1d9c_7a62_4906_a44c_7f7a6d8744b4%21%2Cdfg_ramps_8fb28e3c_4344_409b_9e47_b19c1b8c5fe0%21%2Cdfg_jetty_6a70f09c_fc73_4c48_be61_c35b9f2a7094%21%2Cdfg_fish_landing_centers_b5f571c3_5a64_4ae9_8413_289a912e2f37%21%2Cdfg_aqua_culture_005788c0_d630_42c1_a61f_178234cc61f4%21%2Cdah_cattle_feed_factory_d4f517d5_db91_493c_8b8c_d3cb1062d369%21%2Cdah_egg_production_ff7dac52_5c84_4f17_96eb_2621f7ed01c4%21%2Cdah_veterinary_centres_b9b0b3ac_35e7_4973_a175_f515fbc0efd5%21%2Cdah_sumul_dairy_a0d775d5_8048_4858_869b_3083b34c0bcf%21%2Cdah_production_cattle_244945b5_f092_4644_a585_1601ce097c6c%21%2Cdah_milk_production_70534439_ebaa_4c88_bbb9_f44cae179078%21%2Cdah_milk_processing_unit_8d3ff9f8_387c_4d52_b5a5_ad0ab020fc10%21%2Cdah_farms_e208fb45_f1d4_4489_ae7b_753fc32d4b07%21%2Cgagri_landform_1b36389a_a5c2_4307_8515_beb0e49ceef6%21%2Cdslr_goa_villages_c9939cd5_f3c8_4e94_8125_38adb10e6f45%2Cdaa_asi_sites_9b100a72_f84f_4114_b81f_42f5e46334b1%21%2Ctdc_gurudwara_e1ff2fde_1fbd_41aa_b1af_0f844ebdbee8%21%2Ctdc_mosque_05493477_4f6f_4973_8edc_ae8d6e1dc2ef%21%2Ctdc_church_ca9f3144_cca2_402a_bb7c_85126a42a69b%21%2Ctdc_temple_33d6e141_2ae9_4a43_909a_f252ef6f27d6%21%2Cgfd_range_ac0c898d_b912_43e5_8641_cc8d558b96c2%21%2Cgfd_wls_29b8d326_2d60_4bde_b743_6a239516c86c%21%2Cgfd_eco_sensitive_zone_451208a2_46f8_45aa_ba54_a5e5278aa824%21%2Cdhs_institute_63eb16bc_7d5c_4804_b7c3_99b9481eae1d%21%2Cdhs_hospital_c90b25e4_f64d_49f5_8696_410dfe8b18bd%21%2Cdhs_uhc_882ec1f1_633e_4411_b223_c0fe874575b2%21%2Cdhs_phc_771cb209_c40a_4786_ab15_122f5b8caf7f%21%2Cdhs_chc_43f53098_e034_404f_a7c4_bbc949038e5a%21%2Cdhs_ayurvedic___homeopathic_dispensaries_339b4c62_c1a7_4b6b_b8c6_272ec8a7e46a%21%2Cdhs_hsc_0e3ffe3f_21f5_4201_8596_d6b37a1d8f10%21%2CGoaClinic196responses_4thMay2026_da6dab5f_95dc_4d8c_88d2_7ebb794afb11%21%2Cdot_bus_stop_9a5e21ba_b562_45bc_a372_dfe71301af16%21%2Cgkr_railway_line_943f6fe0_5c1d_461e_bf1f_e914b2991191%21%2Cdot_rto_checkpost__af7f50e9_7412_4658_a40a_5d88d303d3ab%21%2Cdot_traffic_signal_b29280ac_53eb_4207_b713_5d965dd36f5c%21%2Cdot_depot_c46b1f5c_d838_4bab_bac3_6f9eb54bd7e5%21%2Cgkr_railway_station_eeffd0d6_ac46_4f69_a6b3_952cf2687ea2%21%2Cktc_bus_stops_1272f729_fbe6_49fb_9873_5d2d6fb2f99d%21%2Cgdte_schools_a53455c4_c969_4bc6_af70_e0403df19623%21%2Cdtw_ashram_school_8e3e826e_8cc5_4ebb_b7b6_e159a591143d%21%2Cgdte_iti_college_5c51844a_d03d_4745_9a27_dfc44351d160%21%2Cgdte_government_institute_976db146_84af_4c70_80cf_625726d858bf%21%2Cgdte_college_26d0511b_5a9d_4c94_983a_4d99d24ee293%21%2Cgoa_villages_f7a04d50_013c_4d33_b3f0_45e1cd5ed8fc%21%2Cgoa_taluka_boundary_9e52e7ed_a0ef_4390_b5dc_64ab281214f5%21%2Cgoa_district_boundary_81d4650d_4cdd_42c3_bd42_03a4a958b5dd%21%2Cgoa_boundary_ae71ccc6_6c5c_423a_b4fb_42f925d7ddc0%21';

export const handlers = {

    /**
     * Bhunaksha Occupant Details
     * Fetches land occupant information from Goa Bhunaksha API
     *
     * Used for: Survey plot boundaries layer
     * Properties needed: plot, giscode
     */
    getBhunakshaInfo: async ({ feature, lngLat }) => {
        console.log('=== BHUNAKSHA HANDLER CALLED ===', new Date().toISOString());
        console.log('Feature:', feature);

        const plot = feature.properties.plot || '';
        const giscode = feature.properties.giscode || '';

        // Format giscode for API: insert commas after 2, 10, 18 characters
        let levels = '';
        if (giscode.length >= 18) {
            const district = giscode.substring(0, 2);
            const taluka = giscode.substring(2, 10);
            const village = giscode.substring(10, 18);
            const sheet = giscode.substring(18);
            levels = `${district}%2C${taluka}%2C${village}%2C${sheet}`;
        } else {
            // Fallback if giscode format is unexpected
            levels = '01%2C30010002%2C40107000%2C000VILLAGE';
        }

        // URL encode the plot number
        const plotEncoded = plot.replace(/\//g, '%2F');

        // Official Bhunaksha record URL (linked for users to verify)
        const apiUrl = `https://bhunaksha.goa.gov.in/bhunaksha/ScalarDatahandler?OP=5&state=30&levels=${levels}%2C&plotno=${plotEncoded}`;

        // Plot extent for the OneMap Goa lookup: feature geometry, else ~100m around the click
        const coords = [];
        const collect = (c) => typeof c?.[0] === 'number' ? coords.push(c) : (c || []).forEach(collect);
        collect(feature.geometry?.coordinates);
        let bbox = null;
        if (coords.length) {
            const lngs = coords.map(c => c[0]);
            const lats = coords.map(c => c[1]);
            bbox = [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
        } else if (lngLat) {
            const d = 0.0005;
            bbox = [lngLat.lng - d, lngLat.lat - d, lngLat.lng + d, lngLat.lat + d];
        }
        const fetchUrl = bbox
            ? `https://amche-atlas-production.up.railway.app/goa-plot-info?giscode=${encodeURIComponent(giscode)}&plot=${encodeURIComponent(plot)}&bbox=${bbox.map(n => n.toFixed(6)).join(',')}`
            : '';

        // OneMap Goa centred on the plot
        let oneMapUrl = 'https://onemapgoagis.goa.gov.in/map/';
        if (bbox) {
            const lng = (bbox[0] + bbox[2]) / 2;
            const lat = (bbox[1] + bbox[3]) / 2;
            const x = lng * 20037508.34 / 180;
            const y = Math.log(Math.tan((90 + lat) * Math.PI / 360)) / (Math.PI / 180) * 20037508.34 / 180;
            oneMapUrl += `?l=${ONEMAP_GOA_LAYERS}&bl=mmi&t=goa_default&c=${Math.round(x)}%2C${Math.round(y)}&s=4000`;
        }

        // Easter egg: Check if 'india-esz' layer is loaded to bypass delay
        const urlParams = new URLSearchParams(window.location.search);
        const layersParam = urlParams.get('layers') || '';
        const hasEszLayer = layersParam.includes('india-esz');
        const delay = hasEszLayer ? 0 : 3000;

        // Generate deterministic ID based on feature properties for caching
        const requestId = `bhunaksha-${giscode}-${plot.replace(/\//g, '-')}`;

        console.log('[Bhunaksha] Generated request ID:', requestId);
        console.log('[Bhunaksha] Plot:', plot, 'GISCode:', giscode);
        console.log('[Bhunaksha] API URL:', apiUrl);
        console.log('[Bhunaksha] Delay:', delay);

        // Return loading placeholder with inline script that will execute in iframe context
        const loadingText = delay > 0
            ? `Please wait... requesting land record. <a href="${apiUrl}" target="_blank">View on Bhunaksha</a>`
            : 'Loading...';

        return `
            ${externalDataCard({
                id: requestId,
                title: 'Land Record',
                icon: 'person-vcard',
                links: [
                    { label: 'Goa Land Record', href: 'https://bhunaksha.goa.gov.in/' },
                    { label: 'Form I & XIV', href: 'https://dslr.goa.gov.in/f114new.aspx' },
                    { label: 'Property Register', href: 'https://goaonline.gov.in/Appln/UIL/LandRecords?__Key=&__cscKey=' },
                    { label: 'Verify on Bhunaksha', href: apiUrl },
                    { label: 'Verify on OneMap Goa', href: oneMapUrl }
                ],
                source: { label: 'OneMap Goa', href: oneMapUrl, note: 'Retrieved live. For information purposes only' },
                loadingHTML: externalDataLoading(loadingText)
            })}
            <script>
                (function() {
                    // Initialize global cache if not exists
                    if (!window.__bhunakshaCache) {
                        window.__bhunakshaCache = new Map();
                    }

                    const requestId = '${requestId}';
                    const apiUrl = '${apiUrl.replace(/'/g, "\\'")}';
                    const fetchUrl = '${fetchUrl.replace(/'/g, "\\'")}';
                    const delay = ${delay};

                    const container = document.getElementById(requestId);
                    if (!container) {
                        console.error('[Bhunaksha] Container not found:', requestId);
                        return;
                    }

                    // Check global cache first
                    if (window.__bhunakshaCache.has(requestId)) {
                        console.log('[Bhunaksha] Using cached result for:', requestId);
                        const cachedHTML = window.__bhunakshaCache.get(requestId);
                        container.innerHTML = cachedHTML;
                        container.setAttribute('data-executed', 'true');
                        return;
                    }

                    // Check if this script has already been executed for this container
                    if (container.getAttribute('data-executed') === 'true') {
                        console.log('[Bhunaksha] Script already executed for:', requestId);
                        return;
                    }

                    // Mark as executed to prevent re-execution
                    container.setAttribute('data-executed', 'true');

                    console.log('[Bhunaksha] Script executing for:', requestId);

                    setTimeout(async function() {

                    try {
                        // Wait for delay
                        if (delay > 0) {
                            console.log('[Bhunaksha] Waiting', delay, 'ms before fetching...');
                            await new Promise(resolve => setTimeout(resolve, delay));
                        }

                        if (!document.body.contains(container)) {
                            console.warn('[Bhunaksha] Container removed from DOM during delay, skipping update');
                            return;
                        }

                        if (!fetchUrl) throw new Error('No plot geometry available');
                        const response = await fetch(fetchUrl);
                        if (!response.ok) throw new Error('Proxy returned ' + response.status);
                        const data = await response.json();
                        console.log('[Bhunaksha] Data received:', data);

                        const record = (data.plots || [])[0];
                        const rows = [];
                        if (record?.occupants?.length) rows.push(['Occupants', record.occupants.join('\\n')]);
                        if (record?.category) rows.push(['Category', record.category]);
                        const contentHTML = rows.length
                            ? window.externalData.rows(rows)
                            : window.externalData.message('No occupant data available');

                        if (!document.body.contains(container)) {
                            console.warn('[Bhunaksha] Container removed from DOM during fetch, skipping update');
                            return;
                        }

                        const finalHTML = contentHTML;
                        container.innerHTML = finalHTML;
                        // Cache the final result
                        window.__bhunakshaCache.set(requestId, finalHTML);
                        // Keep the executed flag
                        container.setAttribute('data-executed', 'true');
                    } catch (error) {
                        console.error('[Bhunaksha] Error:', error);
                        const errorHTML = window.externalData.message('<sl-icon name="exclamation-octagon" style="font-size:14px;flex-shrink:0;"></sl-icon><span>Error fetching land record. <a href="' + apiUrl + '" target="_blank">View record on Bhunaksha</a></span>', 'error');
                        if (container && document.body.contains(container)) {
                            container.innerHTML = errorHTML;
                            // Cache the error result too
                            window.__bhunakshaCache.set(requestId, errorHTML);
                            container.setAttribute('data-executed', 'true');
                        }
                    }
                    }, 0);
                })();
            </script>
        `;
    },

};

/**
 * ============================================================================
 * CONFIGURATION REFERENCE:
 * ============================================================================
 *
 * This file (config/goa.js) contains handlers for the Goa atlas.
 *
 * To use these handlers in goa.atlas.json, add to the layer's inspect property:
 *
 * {
 *   "id": "plots",
 *   "inspect": {
 *     "id": "id",
 *     "label": "plot",
 *     "fields": ["villagenam", "talname"],
 *     "onClick": "getBhunakshaInfo"
 *   }
 * }
 *
 * Available functions:
 * - getBhunakshaInfo: Fetches occupant details for plot layers
 * - waterBodyInfo: Shows water body details
 * - fireTruckStatus: Displays fire truck status with color coding
 *
 * This file also exports `dataFunctions` for `type: "js"` layers, used to
 * gather/transform a fetched API response into GeoJSON. Add a `type: "js"`
 * layer in goa.atlas.json with `id` matching a `dataFunctions` key:
 *
 * {
 *   "id": "aqi",
 *   "type": "js",
 *   "url": "https://backend.aqionline.in/api/devices?page=1&limit=50"
 * }
 *
 * Available data functions:
 * - aqi: Paginates the AQI Online devices API and converts device readings
 *        into a GeoJSON FeatureCollection of point features
 *
 * ============================================================================
 */
