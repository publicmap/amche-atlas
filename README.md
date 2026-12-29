# amche-atlas

**amche-atlas** is designed to be a flexible and interactive web based GIS software to quickly visualize spatial data layers from a variety of data sources.

amche-atlas is currently deployed at the following urls:
- Homepage: https://amche.in/ 
- Development preview: https://amche.in/dev

**Forks**
- [Goa Disaster Management Dashboard](https://github.com/alansaviolobo/dfes-dmp)

`amche` translates to 'ours' in [Konkani](https://en.wikipedia.org/wiki/Konkani_language), the native language of the [Konkan region](https://en.wikipedia.org/wiki/Konkan). 

The region lies along India's [western ghats mountain range](https://en.wikipedia.org/wiki/Western_Ghats), recognized as one of the [world’s eight ‘hottest hotspots’ of biological diversity](https://whc.unesco.org/en/list/1342/).

**amche.in**

This is a citizen maintained map portal for the state of Goa, India that realizes the vision of [The National Geospatial Policy, 2022](https://dst.gov.in/sites/default/files/National%20Geospatial%20Policy.pdf).

> - 2.1.1. To make India a World Leader in Global Geospatial space with the best in the class ecosystem for
innovation.
> - 2.1.2. To develop a coherent national framework in the country and leverage it to move towards digital
economy and improve services to citizens.
> - 2.1.3. To enable easy availability of valuable Geospatial data collected utilizing public funds, to businesses
and general public.
> - 2.1.4. To have a thriving Geospatial industry in the country involving private enterprise.
>
> **Atmanirbhar Bharat**: The Policy recognizes the importance of locally available and locally
relevant Maps and Geospatial Data in improved planning and management of resources and better serving
the specific needs of the Indian population. The Policy aims to create an enabling ecosystem thereby
providing a conducive environment to Indian Companies that will enable them to make India self-reliant in
producing and using their own Geospatial data /information as also compete with foreign companies in the
global space.

![](./assets/img/og_image.jpg)

## Background

The [74th Amendment to the Constitution of India](https://www.india.gov.in/my-government/constitution-india/amendments/constitution-india-seventy-fourth-amendment-act-1992) added the [12th Schedule](https://www.mea.gov.in/Images/pdf1/S12.pdf) that empowered local bodies with greater democratic powers for local governance specifically the common requirement of spatial planning between urban and rural areas.

> 243ZD (3) (A) (i) matters of common interest between the Panchayats and the Municipalities including spatial planning, sharing of water and other physical and natural resources, the integrated development of infrastructure and environmental conservation
> https://www.india.gov.in/my-government/constitution-india/amendments/constitution-india-seventy-fourth-amendment-act-1992

In pursuant to this goal, the Government of India has supported the creation of various critical datasets and tools to empower participatory planning at a local level alongside greater access to open spatial data:

**Portals**
- [Bhuvan Panchayat: Space-based Information Support for Decentralised Planning (SISDP)](https://bhuvanpanchayat.nrsc.gov.in/)
- [Gram Manchitra](https://informatics.nic.in/uploads/pdfs/51ebda15_28_30_egov_grammanchitra_jan_25.pdf)
- [eGramSwaraj](https://egramswaraj.gov.in/)

**Policy**
- [National Data Sharing and Accessibility Policy (NDSAP)](https://dst.gov.in/national-data-sharing-and-accessibility-policy-0)
- [The National Geospatial Policy, 2022](https://dst.gov.in/sites/default/files/National%20Geospatial%20Policy.pdf)

At the grassroots level, citizens continue to face difficulties in reliable access to these portals and datasets for effective use. The birth of amche-atlas has its roots in leveraging the best in class technology tools to simplify access to these public datasets in the state of Goa and empower grassroots level decentralized planning as envisaged by the Constitution.

## UN Sustainable Development Goals

amche-atlas contributes to the following [UN Sustainable Development Goals](https://sdgs.un.org/goals):

[![SDG 6](https://img.shields.io/badge/SDG%206-Clean%20Water%20and%20Sanitation-26BDE2)](https://sdgs.un.org/goals/goal6)
[![SDG 11](https://img.shields.io/badge/SDG%2011-Sustainable%20Cities%20and%20Communities-FD9D24)](https://sdgs.un.org/goals/goal11)
[![SDG 13](https://img.shields.io/badge/SDG%2013-Climate%20Action-3F7E44)](https://sdgs.un.org/goals/goal13)
[![SDG 14](https://img.shields.io/badge/SDG%2014-Life%20Below%20Water-0A97D9)](https://sdgs.un.org/goals/goal14)
[![SDG 15](https://img.shields.io/badge/SDG%2015-Life%20on%20Land-56C02B)](https://sdgs.un.org/goals/goal15)
[![SDG 16](https://img.shields.io/badge/SDG%2016-Peace%2C%20Justice%20and%20Strong%20Institutions-00689D)](https://sdgs.un.org/goals/goal16)
[![SDG 17](https://img.shields.io/badge/SDG%2017-Partnerships%20for%20the%20Goals-19486A)](https://sdgs.un.org/goals/goal17)

- **6 Clean Water and Sanitation** - waterbody, wetland, watershed and irrigation command area maps
- **11 Sustainable Cities and Communities** - regional plans, cadastral and zoning layers for participatory spatial planning
- **13 Climate Action** - disaster management, flood and terrain data for climate resilience
- **14 Life Below Water** - coastal regulation zones, khazans and mangroves
- **15 Life on Land** - forests, protected areas and the biodiversity of the Western Ghats
- **16 Peace, Justice and Strong Institutions** - public access to government records and geospatial information
- **17 Partnerships for the Goals** - open data and open source built with government, community and civil society partners

## Data 

The various map layers are sourced from available open data published by government and community sources. Please check the individual layer details on amche.in for more complete source information. Please verify the accuracy of any dataset with the respective source. 

**State Level**
- [Bhunaksha, Directorate of Settlement & Land Records, Government of Goa](https://bhunaksha.goa.gov.in/bhunaksha/)
  - Cadastral plot boundaries
  - Statewide plot search by village + survey number — see [docs/CADASTRAL-SEARCH.md](docs/CADASTRAL-SEARCH.md)
- [Town & Country Planning Department, Government of Goa (TCP)](https://tcp.goa.gov.in/)
  - Regional Plan for Goa 2021
- [Department of Water Resources, Government of Goa](https://goawrd.gov.in/)
  - Waterbody Atlas of Goa 2023
  - Tillari Project Command Area Development Scheme
- [Government of Goa Gazette Notifications](https://archive.org/search?query=creator%3A%22Government+of+Goa%22&sort=-date)
  - Private Forests
  - Notified Wetlands
  - Notified Khazans

Notified layers have been manually georeferenced and digitized from public records by the [amche.in Community](https://github.com/publicmap/amche-atlas/issues)

**National level**
- [ISRO Space Based Earth Observation Applications](https://www.isro.gov.in/SpaceBasedEarthObservationServices.html) | [Bhuvan](https://bhuvan-app1.nrsc.gov.in/) ([Wiki](https://bhuvan.nrsc.gov.in/wiki/index.php/List_of_Vector_(Thematic_Maps)_datasets))
- [National Center For Sustainable Coastal Management (NCSCM)](https://czmp.ncscm.res.in/)
- [National Centre of Geo-Informatics (MeitY-NCOG)](https://mss.ncog.gov.in/login)
- [Ministry of Agriculture & Farmers Welfare, Government of India](https://soilhealth.dac.gov.in/slusi-visualisation/)
- [Ministry of Jal Shakti, Government of India](https://indiawris.gov.in/)
- [Swachh Bharat Mission](https://sbm-g-esriindia1.hub.arcgis.com/)
- [Bharatmaps (NIC)](https://bharatmaps.gov.in/BharatMaps/Home/Map)
- [Survey Of India](https://onlinemaps.surveyofindia.gov.in/FreeMapSpecification.aspx)
- [Election Commission of India (ECI)](https://www.eci.gov.in/delimitation)
- [Perry-Castañeda Library Map Collection, The University of Texas at Austin](https://maps.lib.utexas.edu/maps/ams/india/)
- [DataMeet.org - India Open Data Community](https://datameet.org/)

**Global Level**

- [NASA](https://asterweb.jpl.nasa.gov/gdem.asp)
- [OpenStreetMap Project](https://www.openstreetmap.org/#map=12/15.4661/73.8604) / [OSM India Community](https://www.openstreetmap.in/)

### Data hosting

Data is directly mirrored from external sources and is not hosted or controlled by amche.in

- [IndianOpenMaps](https://indianopenmaps.fly.dev) vector tile data mirror for government open datasets
- [mapwarper.net](https://mapwarper.net/layers/2054) for georeferencing and serving scanned or PDF maps via TMS
- [Github](https://gist.github.com) for GeoJSON hosting
- [Maphub](https://www.maphub.co/) for community spatial data hosting
- [Wikimedia Commons](https://commons.wikimedia.org/) for out of copyright scanned maps and data

See [/data](./data) for more information for any custom data processing code.

## Development

The development of amche.in was largely done with [Cursor](https://www.cursor.com/) and [Claude](https://claude.ai/). The website has a simple static site structure with minimal Javascript libraries and is intentionally developed to be as simple as possible to setup, contribute and test with minimum dependencies.

**Setup**
- To setup, open your terminal:
  - `git clone git@github.com:publicmap/amche-atlas.git` and `cd amche-atlas`
  - Requires [Node.JS](https://nodejs.org/en). Verify Node and NPM installation has no errors. Windows users may have to run ` Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned -Force` if running scripts are blocked in terminal.
``` 
node -v
npm -v
```
  - `npm install` to install all code dependencies
  - `npm start` to start a local server. Open `http://localhost:4035/` in your browser

**Contributing**

- Source code hosted on Github and served via [Github Pages](https://pages.github.com/)
  - Code on `main` branch deploys to https://amche.in and `dev` branch to https://amche.in/dev . Deployment time is currently under 1 minute.
- Take a look at the [open issues](https://github.com/publicmap/amche-atlas/issues) (especially [good first issues](https://github.com/publicmap/amche-atlas/labels/good%20first%20issue)) to find something to contribute to
  - Make sure the [issues](https://github.com/publicmap/amche-atlas/issues) you are working on are clear and well documented before working on them
  - While working with AI coding, remember to `git commit <file> -m "Committing these changes since it works"` and `git reset --hard` if you need to discard all changes since the last commit when things do not work
  - Reload the page locally to test changes or use `git push origin HEAD:dev --force` to preview commits live for user testing on https://amche.in/dev

### Technical Stack

**Basemap**
- [amche-atlas Mapbox Studio style](https://api.mapbox.com/styles/v1/planemad/cm3gyibd3004x01qz08rohcsg.html?title=copy&access_token=pk.eyJ1IjoicGxhbmVtYWQiLCJhIjoiY2x2MzZwbGRyMGdheDJtbXVwdDA4aDNyaCJ9.nbvz6aNGQo68xa4NtWH26A&zoomwheel=true&fresh=true#13.82/15.18819/73.96438)
- [Mapbox Streets v8 vector tiles](https://docs.mapbox.com/data/tilesets/reference/mapbox-streets-v8/) / OpenStreetMap Project
- [Mapbox Satellite imagery](https://www.mapbox.com/maps/satellite) / Maxar

**JS**
- [Mapbox GL JS](https://www.mapbox.com/mapbox-gljs) for client side map rendering and interactivity
- [jQuery](https://jquery.com/) for easy DOM manipulation

**CSS**
- [Shoelace](https://shoelace.style/) for UI components. Mainly used for layer control panel.
- [tailwindcss](https://tailwindcss.com/) for responsive CSS framework
- [Google Fonts](https://fonts.gstatic.com)


## Project Partners

- [OpenStreetMap India](https://openstreetmap.in)
- [DataMeet](https://datameet.org/)
- [Goa Foundation](https://goafoundation.org/)
- [Vivekanand Environment Awareness Brigade (VEAB)](https://veabgoa.com)

**Donors**

- INR 25,000 - [Nagarathna Memorial Grant 2026](https://thejeshgn.com/2026/04/22/nagarathna-memorial-grant-2026-results/#additional-notes) / [
Shweta Taneja](https://shwetawrites.com) / Ashwani Sharma