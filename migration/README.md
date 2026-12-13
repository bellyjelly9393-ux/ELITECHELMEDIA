# Public site build

    node migration/lean-elite-public/build.mjs <new-output-dir>   # builds the site, publishes nothing
    node migration/test-all.mjs                                   # build tests

The build copies committed files only (`HEAD`).
