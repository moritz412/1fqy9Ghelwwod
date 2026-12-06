[out:json][timeout:180];
(
  way["building"](52.4975,13.2960,52.5100,13.3420);
  way["building:part"](52.4975,13.2960,52.5100,13.3420);
  way["highway"](52.4975,13.2960,52.5100,13.3420);
  way["railway"](52.4975,13.2960,52.5100,13.3420);
  way["leisure"~"park|playground|garden"](52.4975,13.2960,52.5100,13.3420);
  way["landuse"~"grass|forest"](52.4975,13.2960,52.5100,13.3420);
  node["natural"="tree"](52.4975,13.2960,52.5100,13.3420);
  node["highway"~"street_lamp|traffic_signals"](52.4975,13.2960,52.5100,13.3420);
  node["shop"](52.4975,13.2960,52.5100,13.3420);
  node["amenity"](52.4975,13.2960,52.5100,13.3420);
);
out geom qt;
