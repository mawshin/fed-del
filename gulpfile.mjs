import path from 'node:path';
import gulp from 'gulp';
import browserSyncLib from 'browser-sync';
import * as dartSass from 'sass';
import gulpSass from 'gulp-sass';
import autoprefixer from 'gulp-autoprefixer';
import cssmin from 'gulp-clean-css';
import concat from 'gulp-concat';
import uglify from 'gulp-uglify';
import postcss from 'gulp-postcss';
import reporter from 'postcss-reporter';
import syntaxScss from 'postcss-scss';
import stylelint from 'stylelint';
import stylistic from '@stylistic/stylelint-plugin';
import newer from 'gulp-changed';
import { deleteAsync } from 'del';
import merge from 'ordered-read-streams';

const sass = gulpSass(dartSass);
const browserSync = browserSyncLib.create();

// Dart Sass: also resolve imports like "./node_modules/susy/..." from the project root
const sassOptions = { loadPaths: ['scss', process.cwd()] };

// Formatting rules moved out of stylelint core into @stylistic/stylelint-plugin
const STYLE = '@stylistic/';
const stylelintConfig = {
    plugins: [stylistic],
    rules: {
        'block-no-empty': true,
        'color-no-invalid-hex': true,
        'function-url-quotes': 'always',
        'media-feature-name-no-vendor-prefix': true,
        'property-no-vendor-prefix': true,
        'value-no-vendor-prefix': true,
        [STYLE + 'declaration-colon-space-after']: 'always',
        [STYLE + 'declaration-colon-space-before']: 'never',
        [STYLE + 'function-comma-space-after']: 'always',
        [STYLE + 'media-feature-colon-space-after']: 'always',
        [STYLE + 'media-feature-colon-space-before']: 'never',
        [STYLE + 'max-empty-lines']: 5,
        [STYLE + 'number-no-trailing-zeros']: true,
        // replaces the removed "block-no-single-line" rule
        [STYLE + 'block-opening-brace-newline-after']: 'always',
        [STYLE + 'block-closing-brace-newline-before']: 'always',
        [STYLE + 'declaration-block-trailing-semicolon']: 'always',
        [STYLE + 'selector-list-comma-space-before']: 'never',
        [STYLE + 'string-quotes']: 'double',
    }
};

/**
 * When a file is deleted from the source folder, delete its copy in the output folder
 */
function mirrorDeletes(watcher, from, to) {
    watcher.on('unlink', function (filepath) {
        const relative = path.relative(path.normalize(from), path.normalize(filepath));
        return deleteAsync(path.join(to, relative));
    });
}

/**
 * Lint scss
 */
gulp.task('scss-lint', function () {
    const processors = [
        stylelint({ config: stylelintConfig }),
        reporter({ clearReportedMessages: true })
    ];

    return gulp.src([
        'app/assets/sass/*.scss', 'app/assets/sass/**/*.scss',
        // Ignore linting vendor assets
        '!app/assets/sass/_settings.scss', '!app/assets/sass/_components.ie-specific.scss', '!app/assets/sass/_shame.scss', '!app/assets/sass/lib/*.scss', '!app/assets/sass/vendor/**/*.scss'
    ], { allowEmpty: true })
        .pipe(postcss(processors, { syntax: syntaxScss }));
});

/**
 * Compile files from scss
 */
gulp.task('sass', function () {
    const scssStream = gulp.src(['app/assets/sass/styles.scss'], { allowEmpty: true, sourcemaps: true })
        .pipe(sass(sassOptions).on('error', function (err) {
            browserSync.notify(err.message);
            sass.logError.call(this, err);
        }))
        .pipe(autoprefixer({ overrideBrowserslist: ['last 15 versions', '> 1%', 'ie 8', 'ie 7'], cascade: true }))
        .pipe(gulp.dest('app/assets/css/', { sourcemaps: '.' }));

    const cssStream = gulp.src(['app/assets/css/bootstrap.min.css', 'app/assets/css/ie10-viewport-bug-workaround.css'], { allowEmpty: true, sourcemaps: true });

    return merge([scssStream, cssStream])
        .pipe(concat('global.css'))
        .pipe(cssmin({ compatibility: 'ie8' }))
        .pipe(gulp.dest('app/assets/css/', { sourcemaps: '.' }));
});

gulp.task('css-concat', gulp.series('sass', function cssConcat() {
    return gulp.src(['app/assets/css/bootstrap.min.css', 'app/assets/css/ie10-viewport-bug-workaround.css', 'app/assets/css/styles.css'], { allowEmpty: true })
        .pipe(concat('global.css'))
        .pipe(gulp.dest('app/assets/css/'));
}));

gulp.task('sass-prod', function () {
    return gulp.src(['app/assets/sass/styles.scss'], { allowEmpty: true, sourcemaps: true })
        .pipe(sass(sassOptions).on('error', sass.logError))
        .pipe(autoprefixer({ overrideBrowserslist: ['last 15 versions', '> 1%', 'ie 8', 'ie 7'], cascade: true }))
        .pipe(cssmin({ compatibility: 'ie8' }))
        .pipe(gulp.dest('app/assets/css/', { sourcemaps: true }));
});

/**
 * Minify custom js scripts
 */
gulp.task('scripts', function () {
    return gulp.src(['app/assets/js/lib/jquery-1.10.2.min.js', 'app/assets/js/init.js'], { allowEmpty: true })
        .pipe(concat('app.min.js'))
        .pipe(gulp.dest('app/assets/js/'));
});

gulp.task('scripts-prod', function () {
    return gulp.src('app/assets/js/app.min.js', { allowEmpty: true })
        .pipe(uglify())
        .pipe(gulp.dest('public/js/'));
});

/**
 * Reload page when views change
 */
gulp.task('views', gulp.series('sass', function copyCss() {
    return gulp.src(['app/assets/css/styles.css'], { allowEmpty: true })
        .pipe(newer('public/css/'))
        .pipe(gulp.dest('public/css/'))
        .pipe(browserSync.stream());
}));

gulp.task('copy-files', function () {
    return gulp.src(['app/assets/*', '!app/assets/{sass,sass/**}'], { allowEmpty: true, encoding: false })
        .pipe(gulp.dest('public/'));
});

gulp.task('sync', function () {
    return gulp.src(['app/assets/**/*', '!app/assets/{sass,sass/**}', '!app/assets/js/{init.js,lib/**}'], { allowEmpty: true, encoding: false })
        .pipe(newer('public/'))
        .pipe(gulp.dest('public/'))
        .pipe(browserSync.stream());
});

/**
 * Launch the Server
 */
gulp.task('browser-sync', gulp.series('sync', function serve(done) {
    browserSync.init({
        // Change as required
        server: {
            baseDir: './public/'
        }
    });
    done();
}));

/**
 * Watch scss files for changes & recompile
 * Watch views folder for changes and reload BrowserSync
 */
gulp.task('watch', function () {
    gulp.watch(['app/assets/sass/*.scss'], gulp.series('views'));
    gulp.watch(['app/assets/js/**/*'], gulp.series('scripts'));
    gulp.watch(['app/assets/images/*', 'app/assets/images/**/*'], gulp.series('sync'));
    gulp.watch(['app/assets/*.html'], gulp.series('sync'));

    const watcher = gulp.watch(['app/assets/**/*', '!app/assets/{sass,sass/**}', '!app/assets/css/styles.css', '!app/assets/css/global.css.map', '!app/assets/js/init.js'], gulp.series('sync'));
    mirrorDeletes(watcher, 'app/assets', 'public');
});

/**
 * Default task, running just `gulp` will compile the sass,
 * compile the scripts, launch BrowserSync & watch files.
 */
gulp.task('default', gulp.parallel('browser-sync', 'watch'));
gulp.task('firstcopy', gulp.series('copy-files'));
gulp.task('build', gulp.parallel('sass-prod', 'scripts-prod'));
