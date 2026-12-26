"""
Tests for CSV loader functionality.

Tests the CSV import mode that allows bypassing RFC connections
by loading data from SE16N CSV exports.
"""

import csv
import json
import pytest
import tempfile
from pathlib import Path
from datetime import datetime

from click.testing import CliRunner

from src.main import cli
from src.ingest.csv_loader import (
    CSVLoader,
    convert_csv_to_orders,
    load_csv_directory,
    VBAK_FIELD_MAP,
    VBAP_FIELD_MAP,
)


class TestCSVLoader:
    """Tests for CSVLoader class."""

    @pytest.fixture
    def sample_vbak_data(self):
        """Sample VBAK data for testing."""
        return [
            ['VBELN', 'AUART', 'VKORG', 'ERDAT', 'NETWR', 'WAERK', 'KUNNR', 'VDATU'],
            ['0000000001', 'OR', '1000', '2024-01-15', '12500.00', 'USD', 'CUST001', '2024-01-22'],
            ['0000000002', 'SO', '2000', '2024-01-16', '45000.00', 'EUR', 'CUST002', '2024-01-20'],
            ['0000000003', 'RE', '1000', '2024-01-17', '2500.00', 'USD', 'CUST001', '2024-01-24'],
        ]

    @pytest.fixture
    def sample_vbap_data(self):
        """Sample VBAP data for testing."""
        return [
            ['VBELN', 'POSNR', 'MATNR', 'WERKS', 'KWMENG', 'NETWR'],
            ['0000000001', '000010', 'MAT-001', '1000', '5', '6250.00'],
            ['0000000001', '000020', 'MAT-002', '1000', '10', '6250.00'],
            ['0000000002', '000010', 'MAT-003', '2000', '2', '30000.00'],
            ['0000000002', '000020', 'MAT-004', '2000', '100', '15000.00'],
            ['0000000003', '000010', 'MAT-001', '1000', '-2', '2500.00'],
        ]

    @pytest.fixture
    def sample_text_data(self):
        """Sample text data for testing."""
        return [
            ['TDNAME', 'TDID', 'TDSPRAS', 'TDLINE'],
            ['0000000001', '0001', 'EN', 'Rush order - expedite processing.'],
            ['0000000001', '0002', 'EN', 'Customer priority account.'],
            ['0000000002', '0001', 'EN', 'International shipment - verify docs.'],
        ]

    @pytest.fixture
    def csv_dir(self, sample_vbak_data, sample_vbap_data, sample_text_data):
        """Create temporary directory with CSV files."""
        with tempfile.TemporaryDirectory() as tmpdir:
            tmppath = Path(tmpdir)

            # Write VBAK
            with open(tmppath / 'VBAK.csv', 'w', newline='') as f:
                writer = csv.writer(f)
                writer.writerows(sample_vbak_data)

            # Write VBAP
            with open(tmppath / 'VBAP.csv', 'w', newline='') as f:
                writer = csv.writer(f)
                writer.writerows(sample_vbap_data)

            # Write texts
            with open(tmppath / 'texts.csv', 'w', newline='') as f:
                writer = csv.writer(f)
                writer.writerows(sample_text_data)

            yield tmppath

    def test_load_from_csv_basic(self, csv_dir):
        """Test basic CSV loading."""
        loader = CSVLoader()
        result = loader.load_from_csv(
            vbak_csv=csv_dir / 'VBAK.csv',
            vbap_csv=csv_dir / 'VBAP.csv',
        )

        assert result.success
        assert len(result.documents) == 3
        assert result.stats['vbak_records'] == 3
        assert result.stats['vbap_records'] == 5

    def test_load_from_csv_with_texts(self, csv_dir):
        """Test CSV loading with text file."""
        loader = CSVLoader()
        result = loader.load_from_csv(
            vbak_csv=csv_dir / 'VBAK.csv',
            vbap_csv=csv_dir / 'VBAP.csv',
            text_csv=csv_dir / 'texts.csv',
        )

        assert result.success

        # Check that texts were loaded for order 1
        doc1 = next(d for d in result.documents if d['doc_key'] == '0000000001')
        assert 'Rush order' in doc1['consolidated_text']
        assert 'priority account' in doc1['consolidated_text']

    def test_document_structure(self, csv_dir):
        """Test that documents have expected structure."""
        loader = CSVLoader()
        result = loader.load_from_csv(
            vbak_csv=csv_dir / 'VBAK.csv',
            vbap_csv=csv_dir / 'VBAP.csv',
        )

        doc = result.documents[0]

        # Check required fields
        assert 'doc_key' in doc
        assert 'consolidated_text' in doc
        assert 'order' in doc
        assert 'dates' in doc
        assert 'timing' in doc
        assert 'sales_org' in doc

        # Check order structure
        order = doc['order']
        assert 'document_number' in order
        assert 'vbeln' in order
        assert 'auart' in order
        assert 'items' in order

    def test_items_linked_to_orders(self, csv_dir):
        """Test that items are correctly linked to orders."""
        loader = CSVLoader()
        result = loader.load_from_csv(
            vbak_csv=csv_dir / 'VBAK.csv',
            vbap_csv=csv_dir / 'VBAP.csv',
        )

        # Order 1 should have 2 items
        doc1 = next(d for d in result.documents if d['doc_key'] == '0000000001')
        assert len(doc1['order']['items']) == 2

        # Order 2 should have 2 items
        doc2 = next(d for d in result.documents if d['doc_key'] == '0000000002')
        assert len(doc2['order']['items']) == 2

        # Order 3 should have 1 item
        doc3 = next(d for d in result.documents if d['doc_key'] == '0000000003')
        assert len(doc3['order']['items']) == 1

    def test_orders_without_a_text_stay_empty(self, csv_dir):
        """An order with no text in the export must not get an invented one."""
        result = CSVLoader().load_from_csv(
            vbak_csv=csv_dir / 'VBAK.csv',
            vbap_csv=csv_dir / 'VBAP.csv',
            text_csv=None,
        )

        assert result.success
        assert [d['consolidated_text'] for d in result.documents] == [''] * len(result.documents)
        assert all(d['order']['header_texts'] == [] for d in result.documents)
        assert result.stats['orders_without_text'] == len(result.documents)

    def test_date_parsing(self, csv_dir):
        """Test various date format parsing."""
        loader = CSVLoader()

        # Test different date formats
        test_dates = [
            ('2024-01-15', datetime(2024, 1, 15)),
            ('20240115', datetime(2024, 1, 15)),
            ('15.01.2024', datetime(2024, 1, 15)),
        ]

        for date_str, expected in test_dates:
            parsed = loader._parse_date(date_str)
            assert parsed is not None
            assert parsed.date() == expected.date()

    def test_missing_vbak_file(self, csv_dir):
        """Test error handling for missing VBAK file."""
        loader = CSVLoader()
        result = loader.load_from_csv(
            vbak_csv=csv_dir / 'nonexistent.csv',
            vbap_csv=csv_dir / 'VBAP.csv',
        )

        assert not result.success
        assert len(result.errors) > 0
        assert 'not found' in result.errors[0].lower()

    def test_missing_vbap_file(self, csv_dir):
        """Test error handling for missing VBAP file."""
        loader = CSVLoader()
        result = loader.load_from_csv(
            vbak_csv=csv_dir / 'VBAK.csv',
            vbap_csv=csv_dir / 'nonexistent.csv',
        )

        assert not result.success
        assert len(result.errors) > 0

    def test_delimiter_detection(self):
        """Test auto-detection of CSV delimiters."""
        loader = CSVLoader()

        # Comma-delimited
        assert loader._detect_delimiter('a,b,c\n1,2,3') == ','

        # Semicolon-delimited (European)
        assert loader._detect_delimiter('a;b;c\n1;2;3') == ';'

        # Tab-delimited
        assert loader._detect_delimiter('a\tb\tc\n1\t2\t3') == '\t'

    def test_field_name_normalization(self):
        """Test that various field name formats are handled."""
        # Check that mapping includes common variants
        assert 'VBELN' in VBAK_FIELD_MAP
        assert 'vbeln' in VBAK_FIELD_MAP
        assert 'Sales Document' in VBAK_FIELD_MAP

        assert 'MATNR' in VBAP_FIELD_MAP
        assert 'Material' in VBAP_FIELD_MAP


class TestCSVDirectoryLoader:
    """Tests for load_csv_directory function."""

    @pytest.fixture
    def csv_dir(self):
        """Create temporary directory with CSV files."""
        with tempfile.TemporaryDirectory() as tmpdir:
            tmppath = Path(tmpdir)

            # Write minimal VBAK
            with open(tmppath / 'VBAK.csv', 'w', newline='') as f:
                writer = csv.writer(f)
                writer.writerow(['VBELN', 'AUART', 'VKORG', 'ERDAT', 'NETWR', 'WAERK', 'KUNNR'])
                writer.writerow(['0000000001', 'OR', '1000', '2024-01-15', '10000', 'USD', 'C001'])

            # Write minimal VBAP
            with open(tmppath / 'VBAP.csv', 'w', newline='') as f:
                writer = csv.writer(f)
                writer.writerow(['VBELN', 'POSNR', 'MATNR', 'KWMENG', 'NETWR'])
                writer.writerow(['0000000001', '000010', 'MAT001', '5', '10000'])

            yield tmppath

    def test_load_csv_directory(self, csv_dir):
        """Test loading from directory."""
        documents = load_csv_directory(csv_dir)

        assert len(documents) == 1
        assert documents[0]['doc_key'] == '0000000001'

    def test_load_csv_directory_not_found(self):
        """Test error when directory doesn't exist."""
        with pytest.raises(ValueError, match='not found'):
            load_csv_directory('/nonexistent/path')

    def test_load_csv_directory_missing_vbak(self):
        """Test error when VBAK file missing."""
        with tempfile.TemporaryDirectory() as tmpdir:
            tmppath = Path(tmpdir)

            # Only VBAP, no VBAK
            with open(tmppath / 'VBAP.csv', 'w') as f:
                f.write('VBELN,POSNR\n')

            with pytest.raises(ValueError, match='VBAK'):
                load_csv_directory(tmppath)


class TestConvertCSVToOrders:
    """Tests for convert_csv_to_orders function."""

    def test_convert_csv_to_orders(self):
        """Test the convenience conversion function."""
        with tempfile.TemporaryDirectory() as tmpdir:
            tmppath = Path(tmpdir)

            # Create minimal test files
            with open(tmppath / 'vbak.csv', 'w', newline='') as f:
                writer = csv.writer(f)
                writer.writerow(['VBELN', 'AUART', 'ERDAT', 'NETWR', 'WAERK', 'KUNNR'])
                writer.writerow(['0000000001', 'OR', '2024-01-15', '5000', 'USD', 'C001'])

            with open(tmppath / 'vbap.csv', 'w', newline='') as f:
                writer = csv.writer(f)
                writer.writerow(['VBELN', 'POSNR', 'MATNR', 'KWMENG'])
                writer.writerow(['0000000001', '10', 'MAT1', '10'])

            documents = convert_csv_to_orders(
                vbak_csv=tmppath / 'vbak.csv',
                vbap_csv=tmppath / 'vbap.csv',
            )

            assert len(documents) == 1
            assert documents[0]['doc_key'] == '0000000001'


class TestCSVValidation:
    """Tests for CSV validation functionality."""

    def test_validate_csv_structure(self):
        """Test CSV structure validation."""
        loader = CSVLoader()

        with tempfile.TemporaryDirectory() as tmpdir:
            tmppath = Path(tmpdir)

            # Create valid CSV
            with open(tmppath / 'test.csv', 'w', newline='') as f:
                writer = csv.writer(f)
                writer.writerow(['VBELN', 'AUART', 'UnknownCol'])
                writer.writerow(['0001', 'OR', 'value'])

            result = loader._validate_csv(
                tmppath / 'test.csv',
                VBAK_FIELD_MAP,
                'vbeln'
            )

            assert result.valid
            assert 'vbeln' in result.mapped_columns.values()
            assert 'UnknownCol' in result.unmapped_columns

    def test_validate_csv_missing_required_field(self):
        """Test validation fails when required field missing."""
        loader = CSVLoader()

        with tempfile.TemporaryDirectory() as tmpdir:
            tmppath = Path(tmpdir)

            # Create CSV without VBELN
            with open(tmppath / 'test.csv', 'w', newline='') as f:
                writer = csv.writer(f)
                writer.writerow(['AUART', 'NETWR'])
                writer.writerow(['OR', '1000'])

            result = loader._validate_csv(
                tmppath / 'test.csv',
                VBAK_FIELD_MAP,
                'vbeln'
            )

            assert not result.valid
            assert len(result.errors) > 0


class TestEdgeCases:
    """Tests for edge cases and error handling."""

    def test_empty_csv_file(self):
        """Test handling of empty CSV file."""
        loader = CSVLoader()

        with tempfile.TemporaryDirectory() as tmpdir:
            tmppath = Path(tmpdir)

            # Create empty CSV (headers only)
            with open(tmppath / 'VBAK.csv', 'w') as f:
                f.write('VBELN,AUART\n')

            with open(tmppath / 'VBAP.csv', 'w') as f:
                f.write('VBELN,POSNR\n')

            result = loader.load_from_csv(
                vbak_csv=tmppath / 'VBAK.csv',
                vbap_csv=tmppath / 'VBAP.csv',
            )

            assert result.success
            assert len(result.documents) == 0

    def test_special_characters_in_text(self):
        """Test handling of special characters in text."""
        loader = CSVLoader()

        with tempfile.TemporaryDirectory() as tmpdir:
            tmppath = Path(tmpdir)

            # Create files with special characters
            with open(tmppath / 'VBAK.csv', 'w', newline='', encoding='utf-8') as f:
                writer = csv.writer(f)
                writer.writerow(['VBELN', 'AUART', 'ERDAT', 'NETWR', 'KUNNR'])
                writer.writerow(['0001', 'OR', '2024-01-15', '1000', 'C001'])

            with open(tmppath / 'VBAP.csv', 'w', newline='', encoding='utf-8') as f:
                writer = csv.writer(f)
                writer.writerow(['VBELN', 'POSNR', 'MATNR'])
                writer.writerow(['0001', '10', 'MAT-001'])

            with open(tmppath / 'texts.csv', 'w', newline='', encoding='utf-8') as f:
                writer = csv.writer(f)
                writer.writerow(['TDNAME', 'TDID', 'TDSPRAS', 'TDLINE'])
                writer.writerow(['0001', '0001', 'EN', 'Special chars: Munchen, cafe, $100'])

            result = loader.load_from_csv(
                vbak_csv=tmppath / 'VBAK.csv',
                vbap_csv=tmppath / 'VBAP.csv',
                text_csv=tmppath / 'texts.csv',
            )

            assert result.success
            assert 'Munchen' in result.documents[0]['consolidated_text']

    def test_european_number_format(self):
        """Test handling of European number format (comma as decimal)."""
        loader = CSVLoader()

        # Test value cleaning
        assert loader._clean_value('1234,56') == 1234.56
        assert loader._clean_value('1000') == 1000

    def test_thousands_and_decimal_separators(self):
        """Regression: grouped amounts must not collapse 1000x (both US and EU).

        The previous _clean_value turned '1.234,56' into 1.23456.
        """
        loader = CSVLoader()

        # European: period thousands, comma decimal.
        assert loader._clean_value('1.234,56') == pytest.approx(1234.56)
        assert loader._clean_value('1.234.567,89') == pytest.approx(1234567.89)

        # US/standard: comma thousands, period decimal.
        assert loader._clean_value('1,234.56') == pytest.approx(1234.56)
        assert loader._clean_value('1,234,567.89') == pytest.approx(1234567.89)

        # Plain decimal, unchanged.
        assert loader._clean_value('1234.56') == pytest.approx(1234.56)

        # The specific values must be > 1000, not the ~1.2 the old bug produced.
        assert loader._clean_value('1.234,56') > 1000
        assert loader._clean_value('1,234.56') > 1000


class TestRunWithoutTexts:
    """The report describes patterns in order texts, so it must say when texts are missing."""

    @staticmethod
    def _export(folder, orders, texts):
        with open(folder / 'VBAK.csv', 'w', newline='') as f:
            writer = csv.writer(f)
            writer.writerow(['VBELN', 'AUART', 'ERDAT', 'NETWR', 'KUNNR', 'VKORG'])
            for number in orders:
                writer.writerow([number, 'OR', '2024-01-15', '250000', 'C001', '1000'])
        with open(folder / 'VBAP.csv', 'w', newline='') as f:
            writer = csv.writer(f)
            writer.writerow(['VBELN', 'POSNR', 'MATNR'])
            for number in orders:
                writer.writerow([number, '10', 'MAT1'])
        with open(folder / 'texts.csv', 'w', newline='') as f:
            writer = csv.writer(f)
            writer.writerow(['TDNAME', 'TDLINE'])
            writer.writerows(texts)

    @staticmethod
    def _run(folder):
        return CliRunner().invoke(
            cli, ['run', '--csv-mode', '--input-dir', str(folder), '--output-dir', str(folder / 'out')]
        )

    def test_patterns_come_only_from_real_texts(self, tmp_path):
        orders = [f'{n:010d}' for n in range(1, 41)]
        real = ['zebra pallet labels missing', 'zebra credit block released']
        self._export(tmp_path, orders, [[n, real[i % 2]] for i, n in enumerate(orders[:20])])

        result = self._run(tmp_path)

        assert result.exit_code == 0, result.output
        assert '20 of 40 orders have no text' in result.output
        cards = json.loads((tmp_path / 'out' / 'pattern_cards.json').read_text())['cards']
        assert cards
        found = {key for card in cards for key in card['evidence']['doc_keys']}
        assert found <= set(orders[:20])

    def test_stops_when_no_order_has_a_text(self, tmp_path):
        texts = [['999', 'belongs to no order'], ['0000000001', '   ']]
        self._export(tmp_path, ['0000000001', '0000000002'], texts)

        result = self._run(tmp_path)

        assert result.exit_code == 1
        assert 'None of the 2 orders has a text' in result.output
        assert not (tmp_path / 'out' / 'pattern_cards.json').exists()


class TestReportShowsDelays:
    """A phrase that goes with late deliveries must be reported with the delay."""

    def test_late_orders_are_reported_with_their_delay(self, tmp_path):
        rows = {
            'VBAK.csv': [['VBELN', 'AUART', 'ERDAT', 'VDATU', 'NETWR', 'KUNNR', 'VKORG']],
            'VBAP.csv': [['VBELN', 'POSNR', 'MATNR']],
            'VBFA.csv': [['VBELV', 'POSNV', 'VBTYP_V', 'VBELN', 'POSNN', 'VBTYP_N', 'ERDAT']],
            'texts.csv': [['TDNAME', 'TDLINE']],
        }
        for n in range(1, 61):
            order, delivery, late = f'{n:010d}', f'80{n:08d}', n % 2 == 0
            rows['VBAK.csv'].append([order, 'OR', '2024-01-02', '2024-01-09', '100', 'C001', '1000'])
            rows['VBAP.csv'].append([order, '10', 'MAT1'])
            day = (26 if late else 6) + n % 3
            rows['VBFA.csv'].append([order, '10', 'C', delivery, '10', 'J', f'2024-01-{day:02d}'])
            rows['VBFA.csv'].append([delivery, '10', 'J', f'90{n:08d}', '10', 'M', f'2024-01-{day + 1:02d}'])
            rows['texts.csv'].append(
                [order, 'hold until site ready' if late else 'standard shipping please']
            )
        for name, lines in rows.items():
            with open(tmp_path / name, 'w', newline='') as f:
                csv.writer(f).writerows(lines)

        result = CliRunner().invoke(
            cli, ['run', '--csv-mode', '--input-dir', str(tmp_path), '--output-dir', str(tmp_path / 'out')]
        )

        assert result.exit_code == 0, result.output
        # Every order here has the same gap between delivery and invoice, so there is nothing to
        # test. That must not write NaN, which is not valid JSON and stops the viewer.
        def refuse(value):
            raise AssertionError(f'{value} is not valid JSON')

        report = (tmp_path / 'out' / 'pattern_cards.json').read_text()
        cards = json.loads(report, parse_constant=refuse)['cards']
        late_card = next(c for c in cards if 'site ready' in c['top_phrases'])
        effect = next(e for e in late_card['effects'] if e['metric'] == 'order_to_delivery_days')
        assert late_card['is_notable']
        assert effect['is_significant']
        assert effect['difference'] == pytest.approx(10, abs=0.5)
